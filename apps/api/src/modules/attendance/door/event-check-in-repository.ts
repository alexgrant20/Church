import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { Tx } from '../../../db/client';
import { bookingPeople, bookings, branches, events, eventSessions } from '../../../db/schema';
import { branchScope, type EventScope } from '../../event/setup/repository';

const fields = {
	id: bookingPeople.id,
	status: bookings.status,
	branchId: events.branchId,
	startsAt: eventSessions.startsAt,
	endsAt: eventSessions.endsAt,
	checkedInAt: bookingPeople.checkedInAt,
	checkedInByPersonId: bookingPeople.checkedInByPersonId
};

function checkInQuery(tx: Tx, sessionId: string, ids: string[], scope: EventScope) {
	return tx
		.select(fields)
		.from(bookingPeople)
		.innerJoin(bookings, eq(bookings.id, bookingPeople.bookingId))
		.innerJoin(events, eq(events.id, bookings.eventId))
		.innerJoin(branches, eq(branches.id, events.branchId))
		.innerJoin(
			eventSessions,
			and(eq(eventSessions.id, bookings.sessionId), eq(eventSessions.eventId, events.id))
		)
		.where(
			and(
				inArray(bookingPeople.id, ids),
				eq(eventSessions.id, sessionId),
				branchScope(scope),
				eq(events.status, 'published'),
				isNull(bookingPeople.deletedAt),
				isNull(bookings.deletedAt),
				isNull(events.deletedAt),
				isNull(eventSessions.deletedAt),
				isNull(branches.deletedAt)
			)
		);
}

export async function peopleForCheckIn(
	tx: Tx,
	sessionId: string,
	ids: string[],
	scope: EventScope
) {
	// Booking status can change under the event lock, so read it only after acquiring the locks.
	await checkInQuery(tx, sessionId, ids, scope).orderBy(events.id).for('update', { of: events });
	return checkInQuery(tx, sessionId, ids, scope);
}

export function changeTicketCheckIns(
	tx: Tx,
	ids: string[],
	fields: Pick<typeof bookingPeople.$inferInsert, 'checkedInAt' | 'checkedInByPersonId'>
) {
	return tx
		.update(bookingPeople)
		.set(fields)
		.where(and(inArray(bookingPeople.id, ids), isNull(bookingPeople.deletedAt)));
}
