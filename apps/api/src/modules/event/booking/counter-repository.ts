import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Needs } from '@grii/shared';
import type { Tx } from '../../../db/client';
import {
	bookingAddOns,
	bookingPeople,
	eventAddOns,
	eventSessions,
	ticketTypes
} from '../../../db/schema';
import type { EventRow } from '../setup/repository';
import type { BookingRow } from './repository';

export type Capacity = {
	event: number;
	sessions: Record<string, number>;
	ticketTypes: Record<string, number>;
	addOns: Record<string, number>;
};

export async function readCapacity(tx: Tx, event: EventRow) {
	const [sessions, tickets, extras] = await Promise.all([
		tx
			.select({
				id: eventSessions.id,
				held: eventSessions.heldCount,
				limit: eventSessions.capacity
			})
			.from(eventSessions)
			.where(and(eq(eventSessions.eventId, event.id), isNull(eventSessions.deletedAt)))
			.orderBy(eventSessions.id)
			.for('update'),
		tx
			.select({ id: ticketTypes.id, held: ticketTypes.heldCount, limit: ticketTypes.quota })
			.from(ticketTypes)
			.where(and(eq(ticketTypes.eventId, event.id), isNull(ticketTypes.deletedAt)))
			.orderBy(ticketTypes.id)
			.for('update'),
		tx
			.select({ id: eventAddOns.id, held: eventAddOns.heldCount, limit: eventAddOns.stock })
			.from(eventAddOns)
			.where(and(eq(eventAddOns.eventId, event.id), isNull(eventAddOns.deletedAt)))
			.orderBy(eventAddOns.id)
			.for('update')
	]);
	const available = (rows: typeof sessions) =>
		Object.fromEntries(rows.map(({ id, held, limit }) => [id, (limit ?? Infinity) - held]));
	return {
		event: (event.quota ?? Infinity) - event.heldCount,
		sessions: available(sessions),
		ticketTypes: available(tickets),
		addOns: available(extras)
	};
}

export function counterUpdates(eventId: string, needs: Capacity, direction: 1 | -1) {
	const delta = direction * needs.event;
	const updateParts = (table: string, counts: Record<string, number>) => {
		const values = sql.join(
			Object.entries(counts).map(([id, count]) => sql`(${id}::uuid, ${direction * count}::int)`),
			sql`, `
		);
		return sql`update ${sql.identifier(table)} as part set held_count = part.held_count + delta.n
			from (values ${values}) as delta(id, n)
			where part.id = delta.id and part.event_id = ${eventId}`;
	};
	return [
		sql`update events set held_count = held_count + ${delta} where id = ${eventId}`,
		updateParts('event_sessions', needs.sessions),
		updateParts('ticket_types', needs.ticketTypes),
		...(Object.keys(needs.addOns).length ? [updateParts('event_add_ons', needs.addOns)] : [])
	];
}

export async function applyCounterChanges(
	tx: Tx,
	eventId: string,
	needs: Capacity,
	direction: 1 | -1
) {
	const updates = counterUpdates(eventId, needs, direction);
	const queries = updates.map(
		(update, index) => sql`${sql.identifier('counter_' + index)} as (${update})`
	);
	await tx.execute(sql`with ${sql.join(queries, sql`, `)} select 1`);
}

export function bookingCapacity(needs: Needs): Capacity {
	return {
		event: needs.people,
		sessions: { [needs.sessionId]: needs.people },
		ticketTypes: needs.ticketTypes,
		addOns: needs.addOns
	};
}

export function changeCounters(tx: Tx, booking: BookingRow, needs: Needs, direction: 1 | -1) {
	return applyCounterChanges(tx, booking.eventId, bookingCapacity(needs), direction);
}

export async function bookingNeeds(tx: Tx, booking: BookingRow): Promise<Needs> {
	const livePeople = and(eq(bookingPeople.bookingId, booking.id), isNull(bookingPeople.deletedAt));
	const [tickets, extras] = await Promise.all([
		tx
			.select({ id: bookingPeople.ticketTypeId, count: sql<number>`count(*)::int` })
			.from(bookingPeople)
			.where(livePeople)
			.groupBy(bookingPeople.ticketTypeId),
		tx
			.select({ id: bookingAddOns.addOnId, count: sql<number>`count(*)::int` })
			.from(bookingPeople)
			.innerJoin(bookingAddOns, eq(bookingAddOns.bookingPersonId, bookingPeople.id))
			.where(and(livePeople, isNull(bookingAddOns.deletedAt)))
			.groupBy(bookingAddOns.addOnId)
	]);
	return {
		sessionId: booking.sessionId,
		people: tickets.reduce((sum, row) => sum + row.count, 0),
		ticketTypes: Object.fromEntries(tickets.map(({ id, count }) => [id, count])),
		addOns: Object.fromEntries(extras.map(({ id, count }) => [id, count]))
	};
}
