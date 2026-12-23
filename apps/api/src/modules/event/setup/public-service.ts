import { eventPageQuery, type EventDetail } from '@grii/shared';
import { NotFoundError } from '../../../errors';
import { branchByCode } from '../../bulletin/branch-service';
import { hasPaymentAccount } from '../../settings/payment-account-service';
import { getSetting } from '../../settings/service';
import { publicEventRow, publicEventRows, publicExtras, publicSchedule } from './public-repository';
import { placesLeft, summarizeEvent, ticketPrice } from './public-view';
import type { EventScope } from './repository';

export async function listPublicBranchEvents(code: string, query: unknown) {
	return listPublicEvents((await branchByCode(code)).id, query);
}

function groupByEvent<T extends { eventId: string }>(rows: T[]) {
	const groups = new Map<string, T[]>();
	for (const row of rows) {
		const group = groups.get(row.eventId) ?? [];
		group.push(row);
		groups.set(row.eventId, group);
	}
	return groups;
}

export async function listPublicEvents(branchId: string, query: unknown, now = new Date()) {
	const { cursor, limit } = eventPageQuery.parse(query);
	const rows = await publicEventRows(branchId, now, limit + 1, cursor);
	const page = rows.slice(0, limit);
	const { sessions, tickets } = await publicSchedule(page.map(({ id }) => id));
	const sessionsByEvent = groupByEvent(sessions);
	const ticketsByEvent = groupByEvent(tickets);
	const items = page.map((event) =>
		summarizeEvent(
			event,
			{
				sessions: sessionsByEvent.get(event.id) ?? [],
				tickets: ticketsByEvent.get(event.id) ?? []
			},
			now
		)
	);
	const last = items.at(-1);
	return {
		items,
		nextCursor: last && rows.length > limit ? last.firstStartsAt + '/' + last.id : null
	};
}

export async function getPublicEvent(id: string, now = new Date()): Promise<EventDetail> {
	return publicEventDetail(await readPublicEvent(id), now);
}

export async function readPublicEvent(id: string, scope?: EventScope) {
	const event = await publicEventRow(id, scope);
	if (!event) throw new NotFoundError();
	const { branchId } = event;
	const [schedule, { addOns, questions }, onlinePayment, counterInstructions] = await Promise.all([
		publicSchedule([id]),
		publicExtras(id),
		event.currency === 'IDR' && hasPaymentAccount(branchId),
		getSetting('payments.counterInstructions', branchId)
	]);
	return { event, schedule, addOns, questions, onlinePayment, counterInstructions };
}

export function publicEventDetail(
	{
		event,
		schedule,
		addOns,
		questions,
		onlinePayment,
		counterInstructions
	}: Awaited<ReturnType<typeof readPublicEvent>>,
	now: Date
): EventDetail {
	const { description, maxPeoplePerBooking, oneBookingPerPerson, namesRequired, askAddress } =
		event;
	return {
		...summarizeEvent(event, schedule, now),
		description,
		placesLeft: placesLeft(event.quota, event.heldCount),
		maxPeoplePerBooking,
		oneBookingPerPerson,
		namesRequired,
		askAddress,
		onlinePayment,
		counterInstructions,
		bookingOpensAt: event.bookingOpensAt.toISOString(),
		bookingClosesAt: event.bookingClosesAt.toISOString(),
		sessions: schedule.sessions.map(
			({ id, name, startsAt, endsAt, location, capacity, heldCount }) => ({
				id,
				name,
				startsAt: startsAt.toISOString(),
				endsAt: endsAt.toISOString(),
				location,
				placesLeft: placesLeft(capacity, heldCount)
			})
		),
		ticketTypes: schedule.tickets.map((ticket) => ({
			id: ticket.id,
			name: ticket.name,
			price: ticketPrice(ticket, now),
			regularPrice: ticket.price,
			earlyPrice: ticket.earlyPrice,
			earlyUntil: ticket.earlyUntil?.toISOString() ?? null,
			minAge: ticket.minAge,
			maxAge: ticket.maxAge,
			placesLeft: placesLeft(ticket.quota, ticket.heldCount)
		})),
		addOns: addOns.map(({ stock, heldCount, ...addOn }) => ({
			...addOn,
			placesLeft: placesLeft(stock, heldCount)
		})),
		questions
	};
}
