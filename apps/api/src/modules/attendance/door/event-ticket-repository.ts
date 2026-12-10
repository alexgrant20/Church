import { and, eq, gt, ilike, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import {
	bookingPeople,
	bookings,
	branches,
	events,
	eventSessions,
	people,
	ticketTypes
} from '../../../db/schema';
import { branchScope, type EventScope } from '../../event/setup/repository';

const name = sql<string>`coalesce(${people.fullName}, ${bookingPeople.name}, 'Guest')`;
const displayPerson = {
	bookingPersonId: bookingPeople.id,
	name,
	ticketTypeName: ticketTypes.name,
	checkedIn: isNotNull(bookingPeople.checkedInAt).mapWith(Boolean)
};

const liveBooking = and(
	isNull(bookings.deletedAt),
	isNull(events.deletedAt),
	eq(events.status, 'published'),
	isNull(eventSessions.deletedAt),
	isNull(branches.deletedAt)
);
const sessionJoin = and(
	eq(eventSessions.id, bookings.sessionId),
	eq(eventSessions.eventId, events.id)
);

export async function findTicket(code: string, scope: EventScope) {
	const [row] = await db
		.select({
			bookingId: bookings.id,
			eventTitle: events.title,
			sessionName: eventSessions.name,
			sessionId: bookings.sessionId,
			status: bookings.status
		})
		.from(bookings)
		.innerJoin(events, eq(events.id, bookings.eventId))
		.innerJoin(branches, eq(branches.id, events.branchId))
		.innerJoin(eventSessions, sessionJoin)
		.where(and(eq(bookings.ticketCode, code), branchScope(scope), liveBooking));
	return row;
}

function doorPeople() {
	return db
		.select(displayPerson)
		.from(bookingPeople)
		.innerJoin(bookings, eq(bookings.id, bookingPeople.bookingId))
		.innerJoin(events, eq(events.id, bookings.eventId))
		.innerJoin(branches, eq(branches.id, events.branchId))
		.innerJoin(eventSessions, sessionJoin)
		.innerJoin(ticketTypes, eq(ticketTypes.id, bookingPeople.ticketTypeId))
		.leftJoin(people, and(eq(people.id, bookingPeople.personId), isNull(people.deletedAt)));
}

export function ticketPeople(bookingId: string, scope: EventScope) {
	return doorPeople()
		.where(
			and(
				eq(bookings.id, bookingId),
				branchScope(scope),
				liveBooking,
				isNull(bookingPeople.deletedAt)
			)
		)
		.orderBy(bookingPeople.id);
}

export function searchTicketPeople(
	sessionId: string,
	scope: EventScope,
	q: string,
	limit: number,
	cursor?: string
) {
	const pattern = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
	return doorPeople()
		.where(
			and(
				eq(bookings.sessionId, sessionId),
				eq(bookings.status, 'confirmed'),
				branchScope(scope),
				liveBooking,
				isNull(bookingPeople.deletedAt),
				ilike(name, pattern),
				cursor ? gt(bookingPeople.id, cursor) : undefined
			)
		)
		.orderBy(bookingPeople.id)
		.limit(limit);
}
