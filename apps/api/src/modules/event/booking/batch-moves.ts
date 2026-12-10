import { sql } from 'drizzle-orm';
import type { Needs } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { EventRow } from '../setup/repository';
import { applyCounterChanges, type Capacity } from './counter-repository';
import type { BookingRow } from './repository';

type Move = {
	booking: BookingRow;
	needs?: Needs;
	status: BookingRow['status'];
	holdUntil: Date | null;
	refundDue?: boolean;
};

function accumulate(pool: Record<string, number>, counts: Record<string, number>) {
	for (const [id, count] of Object.entries(counts)) pool[id] = (pool[id] ?? 0) + count;
}

function counterTotals(moves: Pick<Move, 'needs'>[]): Capacity {
	const totals: Capacity = { event: 0, sessions: {}, ticketTypes: {}, addOns: {} };
	for (const { needs } of moves) {
		if (!needs) continue;
		totals.event += needs.people;
		accumulate(totals.sessions, { [needs.sessionId]: needs.people });
		accumulate(totals.ticketTypes, needs.ticketTypes);
		accumulate(totals.addOns, needs.addOns);
	}
	return totals;
}

export function applyBookingStates(tx: Tx, eventId: string, moves: Move[], clearUnique: boolean) {
	const value = sql.join(
		moves.map(
			({ booking, status, holdUntil, refundDue }) =>
				sql`(${booking.id}::uuid, ${status}::booking_status, ${holdUntil?.toISOString() ?? null}::timestamptz,
			${refundDue ?? booking.refundDue}::boolean)`
		),
		sql`, `
	);
	return tx.execute(sql`
		with updated as (
			update bookings b set status = target.status, hold_until = target.hold_until, refund_due = target.refund_due,
				updated_at = statement_timestamp()
			from (values ${value}) as target(id, status, hold_until, refund_due)
			where b.id = target.id and b.event_id = ${eventId} and b.deleted_at is null
			returning b.id
		)
		update booking_people p set unique_person = false, updated_at = statement_timestamp()
		from updated where ${clearUnique}::boolean and p.booking_id = updated.id and p.unique_person
			and p.deleted_at is null and p.event_id = ${eventId}`);
}

export async function moveBatch(tx: Tx, event: EventRow, moves: Move[], direction: 1 | -1) {
	if (!moves.length) return [];
	const totals = counterTotals(moves);
	const changes = moves.map(({ booking, status, holdUntil, refundDue }) => ({
		booking,
		fields: { status, holdUntil, ...(refundDue === undefined ? {} : { refundDue }) }
	}));
	await Promise.all([
		totals.event ? applyCounterChanges(tx, event.id, totals, direction) : undefined,
		applyBookingStates(tx, event.id, moves, direction === -1),
		recordAudit(
			tx,
			changes.map(({ booking, fields }) => ({
				actorPersonId: null,
				branchId: event.branchId,
				entityType: 'booking',
				entityId: booking.id,
				action: direction === 1 ? 'booking.offered' : 'booking.expired',
				diff: diffChanges(booking, fields)
			}))
		)
	]);
	return changes.map(({ booking, fields }) => ({ ...booking, ...fields }));
}

export async function paidBookings(tx: Tx, bookings: BookingRow[]) {
	if (!bookings.length) return new Set<string>();
	const ids = sql.join(
		bookings.map(({ id }) => sql`${id}::uuid`),
		sql`, `
	);
	const rows = await tx.execute<{ id: string }>(sql`
		select booking_id as id from payments where booking_id in (${ids}) and status = 'paid' and deleted_at is null
		group by booking_id having sum(amount) > 0`);
	return new Set(rows.map(({ id }) => id));
}
