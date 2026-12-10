import { and, eq, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { Needs } from '@grii/shared';
import { db, type Tx } from '../../../db/client';
import { bookingAddOns, bookingPeople, bookings, events } from '../../../db/schema';
import type { BookingRow } from '../booking/repository';

const live = isNull(bookings.deletedAt);

function lockedRows(tx: Tx, eventId: string, condition: SQL | undefined, limit: number) {
	return tx
		.select()
		.from(bookings)
		.where(and(live, eq(bookings.eventId, eventId), condition))
		.orderBy(bookings.createdAt, bookings.id)
		.limit(limit)
		.for('update');
}

export function waitingRows(tx: Tx, eventId: string) {
	return lockedRows(tx, eventId, eq(bookings.status, 'waitlisted'), 200);
}

function due(now: Date, closed: SQL | undefined) {
	return or(
		and(eq(bookings.status, 'pending'), lte(bookings.holdUntil, now)),
		and(eq(bookings.status, 'waitlisted'), closed)
	);
}

export function dueEvents(now: Date) {
	return db
		.selectDistinct({ id: events.id, branchId: events.branchId })
		.from(bookings)
		.innerJoin(events, eq(events.id, bookings.eventId))
		.where(and(live, isNull(events.deletedAt), due(now, lte(events.bookingClosesAt, now))));
}

export function dueRows(tx: Tx, eventId: string, now: Date, closed: boolean) {
	return lockedRows(tx, eventId, due(now, closed ? sql`true` : sql`false`), 500);
}

export async function waitingNeeds(tx: Tx, rows: BookingRow[]) {
	const needs = new Map<string, Needs>(
		rows.map((row) => [
			row.id,
			{
				sessionId: row.sessionId,
				people: 0,
				ticketTypes: {},
				addOns: {}
			}
		])
	);
	if (!rows.length) return needs;
	const attendees = await tx
		.select({
			bookingId: bookingPeople.bookingId,
			personId: bookingPeople.id,
			ticketTypeId: bookingPeople.ticketTypeId,
			addOnId: bookingAddOns.addOnId
		})
		.from(bookingPeople)
		.leftJoin(
			bookingAddOns,
			and(eq(bookingAddOns.bookingPersonId, bookingPeople.id), isNull(bookingAddOns.deletedAt))
		)
		.where(
			and(isNull(bookingPeople.deletedAt), inArray(bookingPeople.bookingId, [...needs.keys()]))
		);
	const seen = new Set<string>();
	for (const { bookingId, personId, ticketTypeId, addOnId } of attendees) {
		const need = needs.get(bookingId)!;
		if (!seen.has(personId)) {
			seen.add(personId);
			need.people++;
			need.ticketTypes[ticketTypeId] = (need.ticketTypes[ticketTypeId] ?? 0) + 1;
		}
		if (addOnId) need.addOns[addOnId] = (need.addOns[addOnId] ?? 0) + 1;
	}
	return needs;
}

export function counterEventPage(cursor: string | undefined) {
	return db
		.select({ id: events.id })
		.from(events)
		.where(and(isNull(events.deletedAt), cursor ? sql`${events.id} > ${cursor}::uuid` : undefined))
		.orderBy(events.id)
		.limit(100);
}
