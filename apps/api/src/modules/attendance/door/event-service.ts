import { eventPageQuery, eventText, eventUuid } from '@grii/shared';
import { z } from 'zod';
import { ForbiddenError, NotFoundError, WrongEventError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { getCheckInBranchIds } from '../../scope/scope';
import { getSettingsByBranch } from '../../settings/service';
import { assertOpen, latestOpeningCandidate } from '../window';
import { findDoorSession, sessionCandidateBranches, sessionPage } from './event-session-repository';
import { findTicket, searchTicketPeople, ticketPeople } from './event-ticket-repository';

export function eventDoorScope(actor: Actor) {
	const scope = getCheckInBranchIds(actor);
	if (!scope.length) throw new ForbiddenError();
	return scope;
}

async function openDoorSession(scope: ReturnType<typeof eventDoorScope>, id: string, now: Date) {
	const session = await findDoorSession(id, scope);
	if (!session) throw new NotFoundError();
	await assertOpen(session, now);
	return session;
}

export function doorEventSession(actor: Actor, id: string, now = new Date()) {
	return openDoorSession(eventDoorScope(actor), id, now);
}

export async function doorEventSessions(actor: Actor, query: unknown, now = new Date()) {
	const { cursor, limit } = eventPageQuery.parse(query);
	const scope = eventDoorScope(actor);
	const ids = await sessionCandidateBranches(scope, now, latestOpeningCandidate(now));
	if (!ids.length) return { items: [], nextCursor: null };
	const byBranch = await getSettingsByBranch('checkIn.opensMinutes', ids);
	const byMinutes = Map.groupBy(byBranch, ([, minutes]) => minutes);
	const rows = await sessionPage(scope, now, byMinutes, limit + 1, cursor);
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	return {
		items,
		nextCursor: last && rows.length > limit ? last.startsAt.toISOString() + '/' + last.id : null
	};
}

export async function doorTicket(actor: Actor, code: string, query: unknown, now = new Date()) {
	const { sessionId } = z.object({ sessionId: eventUuid }).parse(query);
	const scope = eventDoorScope(actor);
	await openDoorSession(scope, sessionId, now);
	if (!/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(code)) throw new NotFoundError();
	const ticket = await findTicket(code, scope);
	if (!ticket) throw new NotFoundError();
	const { sessionId: actualSession, ...result } = ticket;
	if (actualSession !== sessionId) throw new WrongEventError(result.eventTitle, result.sessionName);
	return { ...result, people: await ticketPeople(result.bookingId, scope) };
}

const peopleQuery = eventPageQuery.extend({
	cursor: eventUuid.optional(),
	q: eventText(200)
});

export async function doorEventPeople(
	actor: Actor,
	sessionId: string,
	query: unknown,
	now = new Date()
) {
	const { q, cursor, limit } = peopleQuery.parse(query);
	const scope = eventDoorScope(actor);
	await openDoorSession(scope, sessionId, now);
	const rows = await searchTicketPeople(sessionId, scope, q, limit + 1, cursor);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items.at(-1)!.bookingPersonId : null };
}
