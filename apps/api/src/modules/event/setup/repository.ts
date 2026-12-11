import { bookings } from '../../../db/schema';
import { and, asc, eq, inArray, isNull, min, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { branches, eventBranches, events, eventSessions, ticketTypes } from '../../../db/schema';

export type EventRow = typeof events.$inferSelect;
export type EventScope = 'all' | string[];
type Conn = Tx | typeof db;

export function branchScope(scope: EventScope) {
	return scope === 'all' ? undefined : inArray(events.branchId, scope);
}

export function liveBranchIds(ids: string[], conn: Conn = db) {
	return conn
		.select({ id: branches.id })
		.from(branches)
		.where(and(inArray(branches.id, ids), isNull(branches.deletedAt)));
}

export function listEventRows(
	scope: EventScope,
	branchId: string,
	limit: number,
	cursor?: [string, string]
) {
	return db
		.select({
			id: events.id,
			title: events.title,
			timezone: branches.timezone,
			status: events.status,
			currency: events.currency,
			location: events.location,
			audience: events.audience,
			quota: events.quota,
			heldCount: events.heldCount,
			bookingClosesAt: events.bookingClosesAt
		})
		.from(events)
		.innerJoin(branches, and(eq(branches.id, events.branchId), isNull(branches.deletedAt)))
		.where(
			and(
				eq(events.branchId, branchId),
				branchScope(scope),
				isNull(events.deletedAt),
				cursor &&
					sql`(${events.bookingClosesAt}, ${events.id}) > (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
			)
		)
		.orderBy(asc(events.bookingClosesAt), asc(events.id))
		.limit(limit + 1);
}

export function firstEventSessionDates(ids: string[], scope: EventScope) {
	return db
		.select({ id: events.id, firstStartsAt: min(eventSessions.startsAt) })
		.from(events)
		.innerJoin(
			eventSessions,
			and(eq(events.id, eventSessions.eventId), isNull(eventSessions.deletedAt))
		)
		.where(and(inArray(events.id, ids), branchScope(scope), isNull(events.deletedAt)))
		.groupBy(events.id);
}

function eventQuery(conn: Conn, id: string, scope: EventScope, bookingId = false) {
	return conn
		.select({
			row: events,
			timezone: branches.timezone,
			nextBookingId: bookingId ? sql<string>`uuidv7()` : sql<string>`null`
		})
		.from(events)
		.innerJoin(branches, eq(branches.id, events.branchId))
		.where(
			and(
				eq(events.id, id),
				branchScope(scope),
				isNull(events.deletedAt),
				isNull(branches.deletedAt)
			)
		);
}

export async function findEvent(id: string, scope: EventScope) {
	const [found] = await eventQuery(db, id, scope);
	return found && { ...found.row, timezone: found.timezone };
}

export async function lockEvent(tx: Tx, id: string, scope: EventScope) {
	const [found] = await eventQuery(tx, id, scope).for('update', { of: events });
	return found?.row;
}

export async function insertEvent(tx: Tx, fields: typeof events.$inferInsert) {
	const [row] = await tx.insert(events).values(fields).returning();
	return row;
}

export async function saveEvent(tx: Tx, row: EventRow, fields: Partial<EventRow>) {
	const [saved] = await tx
		.update(events)
		.set(fields)
		.where(and(eq(events.id, row.id), eq(events.branchId, row.branchId)))
		.returning();
	return saved;
}

export async function eventShares(id: string, conn: Conn = db) {
	const rows = await conn
		.select({ id: eventBranches.branchId })
		.from(eventBranches)
		.innerJoin(branches, eq(eventBranches.branchId, branches.id))
		.where(
			and(
				eq(eventBranches.eventId, id),
				isNull(eventBranches.deletedAt),
				isNull(branches.deletedAt)
			)
		)
		.orderBy(eventBranches.branchId);
	return rows.map((row) => row.id);
}

export async function replaceEventShares(tx: Tx, id: string, before: string[], after: string[]) {
	const removed = before.filter((branchId) => !after.includes(branchId));
	const added = after.filter((branchId) => !before.includes(branchId));
	if (removed.length) {
		await tx
			.update(eventBranches)
			.set({ deletedAt: new Date() })
			.where(and(eq(eventBranches.eventId, id), inArray(eventBranches.branchId, removed)));
	}
	if (added.length) {
		await tx
			.insert(eventBranches)
			.values(added.map((branchId) => ({ eventId: id, branchId })))
			.onConflictDoUpdate({
				target: [eventBranches.eventId, eventBranches.branchId],
				set: { deletedAt: null, updatedAt: sql`clock_timestamp()` }
			});
	}
}

export async function eventParts(id: string, conn: Conn = db) {
	const [sessions, tickets] = await Promise.all([
		conn
			.select()
			.from(eventSessions)
			.where(and(eq(eventSessions.eventId, id), isNull(eventSessions.deletedAt)))
			.orderBy(eventSessions.startsAt, eventSessions.id),
		conn
			.select()
			.from(ticketTypes)
			.where(and(eq(ticketTypes.eventId, id), isNull(ticketTypes.deletedAt)))
			.orderBy(ticketTypes.sort, ticketTypes.id)
	]);
	return { sessions, ticketTypes: tickets };
}

export async function eventHasLiveBookings(tx: Tx, id: string) {
	const [row] = await tx
		.select({ id: bookings.id })
		.from(bookings)
		.where(
			and(
				eq(bookings.eventId, id),
				isNull(bookings.deletedAt),
				inArray(bookings.status, ['pending', 'confirmed', 'waitlisted'])
			)
		)
		.limit(1);
	return !!row;
}

export async function lockEventForBooking(tx: Tx, id: string, scope: EventScope = 'all') {
	const [found] = await eventQuery(tx, id, scope, true).for('update', { of: events }).execute();
	return found;
}
