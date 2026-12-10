import { sql } from 'drizzle-orm';
import type { Needs } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { ConflictError } from '../../../errors';
import type { EventRow } from '../setup/repository';

export function readBookingCapacity(
	tx: Tx,
	eventId: string,
	needs: Needs,
	guestIpHash: Buffer | null
) {
	const guestHash = guestIpHash?.toString('hex') ?? null;
	const select = (table: string, limit: string, ids: string[]) => {
		if (!ids.length) return sql`select null::uuid as id, null::int as free where false`;
		const keys = sql.join(
			ids.map((id) => sql`${id}::uuid`),
			sql`, `
		);
		return sql`select id, ${sql.identifier(limit)} - held_count as free from ${sql.identifier(table)}
			where event_id = ${eventId} and id in (${keys}) and deleted_at is null order by id for update`;
	};
	type Parts = Record<string, number | null>;
	// The three independent sets need scalar aggregates to keep add-on stock out of ticket quota.
	return tx.execute<{
		sessions: Parts;
		tickets: Parts;
		extras: Parts;
		waiting: boolean;
		guestLimit: boolean;
	}>(sql`
		with sessions as (${select('event_sessions', 'capacity', [needs.sessionId])}),
			tickets as (${select('ticket_types', 'quota', Object.keys(needs.ticketTypes))}),
			extras as (${select('event_add_ons', 'stock', Object.keys(needs.addOns))})
		select coalesce((select json_object_agg(id, free) from sessions), '{}') as sessions,
			coalesce((select json_object_agg(id, free) from tickets), '{}') as tickets,
			coalesce((select json_object_agg(id, free) from extras), '{}') as extras,
			exists (select 1 from bookings
				where session_id = ${needs.sessionId} and status = 'waitlisted' and deleted_at is null) as waiting,
			case when ${guestHash}::text is null then false else (
				select count(*) >= 3 from bookings where event_id = ${eventId}
				and guest_ip_hash = decode(${guestHash}, 'hex')
				and status in ('pending', 'confirmed', 'waitlisted') and deleted_at is null
			) end as "guestLimit"`);
}

export function bookingAvailability(
	event: EventRow,
	needs: Needs,
	[capacity]: Awaited<ReturnType<typeof readBookingCapacity>>
) {
	const eventFree = (event.quota ?? Infinity) - event.heldCount;
	const counts = (parts: Record<string, number | null>, expected: number) => {
		if (Object.keys(parts).length !== expected) throw new ConflictError('error_booking_closed');
		return Object.fromEntries(Object.entries(parts).map(([id, free]) => [id, free ?? Infinity]));
	};
	return {
		event: eventFree,
		sessions: counts(capacity.sessions, 1),
		// Offers cannot advance the line with the event quota exhausted.
		waiting: eventFree > 0 && capacity.waiting,
		guestLimit: capacity.guestLimit,
		ticketTypes: counts(capacity.tickets, Object.keys(needs.ticketTypes).length),
		addOns: counts(capacity.extras, Object.keys(needs.addOns).length)
	};
}
