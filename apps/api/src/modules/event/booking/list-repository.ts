import { and, asc, desc, eq, gt, ilike, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../../../db/client';
import {
	bookingPeople,
	bookings,
	branches,
	eventSessions,
	events,
	payments,
	people
} from '../../../db/schema';
import { branchScope, type EventScope } from '../setup/repository';

type Cursor = [string, string];

const fields = {
	id: bookings.id,
	bookerPersonId: bookings.bookerPersonId,
	ticketCode: bookings.ticketCode,
	bookerName: sql<string | null>`coalesce(${people.fullName}, ${bookings.guestName})`,
	total: bookings.total,
	adjustment: bookings.adjustment,
	cancelReason: bookings.cancelReason,
	currency: events.currency,
	status: bookings.status,
	channel: bookings.channel,
	refundDue: bookings.refundDue,
	createdAt: bookings.createdAt,
	eventId: events.id,
	eventTitle: events.title,
	sessionId: eventSessions.id,
	sessionName: eventSessions.name,
	sessionStartsAt: eventSessions.startsAt,
	location: sql<string>`coalesce(${eventSessions.location}, ${events.location})`,
	timezone: branches.timezone,
	holdUntil: bookings.holdUntil
};

function rows() {
	return db
		.select(fields)
		.from(bookings)
		.innerJoin(events, eq(events.id, bookings.eventId))
		.innerJoin(branches, eq(branches.id, events.branchId))
		.innerJoin(eventSessions, eq(eventSessions.id, bookings.sessionId))
		.leftJoin(people, and(eq(people.id, bookings.bookerPersonId), isNull(people.deletedAt)));
}

const live = and(isNull(bookings.deletedAt), isNull(events.deletedAt));
const before = (cursor?: Cursor) =>
	cursor &&
	sql`(${bookings.createdAt}, ${bookings.id}) < (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`;

export function findBookingRow(id: string, personId: string, scope: EventScope) {
	return rows().where(
		and(
			live,
			eq(bookings.id, id),
			or(eq(bookings.bookerPersonId, personId), branchScope(scope) ?? sql`true`)
		)
	);
}

export function findStaffBookingRow(eventId: string, id: string, scope: EventScope) {
	return rows().where(and(live, eq(events.id, eventId), eq(bookings.id, id), branchScope(scope)));
}

export function memberBookingRows(
	personId: string,
	limit: number,
	cursor?: Cursor,
	when?: 'upcoming' | 'past'
) {
	const now = new Date();
	const window =
		when === 'upcoming'
			? gt(eventSessions.endsAt, now)
			: when === 'past'
				? lte(eventSessions.endsAt, now)
				: undefined;
	// The next session comes first; past sessions run from the latest back.
	const order = when === 'upcoming' ? asc : desc;
	const after =
		cursor &&
		sql`(${eventSessions.startsAt}, ${bookings.id}) ${sql.raw(when === 'upcoming' ? '>' : '<')} (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`;
	return rows()
		.where(and(live, eq(bookings.bookerPersonId, personId), window, after))
		.orderBy(order(eventSessions.startsAt), order(bookings.id))
		.limit(limit);
}

export function eventBookingRows(
	eventId: string,
	scope: EventScope,
	limit: number,
	filters: (SQL | undefined)[],
	cursor?: Cursor,
	q?: string
) {
	const term = q && '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
	return rows()
		.where(
			and(
				live,
				eq(events.id, eventId),
				branchScope(scope),
				before(cursor),
				...filters,
				term ? or(ilike(fields.bookerName, term), ilike(bookings.ticketCode, term)) : undefined
			)
		)
		.orderBy(desc(bookings.createdAt), desc(bookings.id))
		.limit(limit);
}

export function bookingCounts(eventId: string, scope: EventScope) {
	return db
		.select({
			status: bookings.status,
			count: sql<number>`count(*)::int`,
			refunds: sql<number>`count(*) filter (where ${bookings.refundDue})::int`
		})
		.from(bookings)
		.innerJoin(events, eq(events.id, bookings.eventId))
		.where(and(live, eq(events.id, eventId), branchScope(scope)))
		.groupBy(bookings.status);
}

export async function bookingStats(ids: string[]) {
	if (!ids.length) return new Map<string, { people: number; checkedIn: number; paid: number }>();
	// Each side is aggregated independently to avoid multiplying payment and attendee rows.
	const results = await db.execute<{
		id: string;
		people: number;
		checkedIn: number;
		paid: number;
	}>(sql`
		select ${bookings.id} as id, coalesce(attendees.people, 0) as people,
			coalesce(attendees.checked_in, 0) as "checkedIn", coalesce(amounts.paid, 0)::float8 as paid
		from ${bookings}
		left join (
			select ${bookingPeople.bookingId}, count(*)::int as people,
				count(${bookingPeople.checkedInAt})::int as checked_in
			from ${bookingPeople} where ${bookingPeople.deletedAt} is null
				and ${bookingPeople.bookingId} in ${ids}
			group by ${bookingPeople.bookingId}
		) attendees on attendees.booking_id = ${bookings.id}
		left join (
			select ${payments.bookingId}, sum(${payments.amount}) as paid
			from ${payments} where ${payments.deletedAt} is null
				and ${payments.status} = 'paid' and ${payments.bookingId} in ${ids}
			group by ${payments.bookingId}
		) amounts on amounts.booking_id = ${bookings.id}
		where ${bookings.id} in ${ids}`);
	return new Map(results.map(({ id, ...stats }) => [id, stats]));
}

export function findGuestBookingRow(id: string) {
	return db
		.select({
			...fields,
			accessTokenHash: bookings.accessTokenHash,
			previousAccessTokenHash: bookings.previousAccessTokenHash
		})
		.from(bookings)
		.innerJoin(events, eq(events.id, bookings.eventId))
		.innerJoin(branches, eq(branches.id, events.branchId))
		.innerJoin(eventSessions, eq(eventSessions.id, bookings.sessionId))
		.leftJoin(people, and(eq(people.id, bookings.bookerPersonId), isNull(people.deletedAt)))
		.where(and(live, eq(bookings.id, id), isNull(bookings.bookerPersonId)));
}

export function findPublicBookingRow(id: string) {
	return rows().where(and(live, eq(bookings.id, id)));
}
