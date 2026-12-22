import type { Needs } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { EventRow } from '../setup/repository';
import { repairCounters } from '../waitlist/counter-check-repository';
import { offerFreed } from '../waitlist/offer';
import { moveBatch, paidBookings } from './batch-moves';
import type { BookingRow } from './repository';

export const scheduledPlaceMoves = {
	async expireBatch(
		tx: Tx,
		event: EventRow,
		rows: BookingRow[],
		needs: Map<string, Needs>,
		now: Date,
		holdMinutes?: number
	) {
		const paid = await paidBookings(tx, rows);
		await moveBatch(
			tx,
			event,
			rows.map((booking) => ({
				booking,
				needs: needs.get(booking.id),
				status: 'expired',
				holdUntil: null,
				refundDue: booking.refundDue || paid.has(booking.id)
			})),
			-1
		);
		return needs.size ? offerFreed(tx, event.id, now, holdMinutes) : 0;
	},
	async offerBatch(
		tx: Tx,
		event: EventRow,
		rows: BookingRow[],
		needs: Map<string, Needs>,
		holdUntil: Date
	) {
		return moveBatch(
			tx,
			event,
			rows.map((booking) => {
				const free = booking.total + booking.adjustment === 0;
				const status = booking.bookerPersonId && free ? 'confirmed' : 'pending';
				return {
					booking,
					needs: needs.get(booking.id),
					status,
					holdUntil: status === 'pending' ? holdUntil : null
				};
			}),
			1
		);
	},
	async reconcile(tx: Tx, event: EventRow) {
		const drift = await repairCounters(tx, event.id);
		if (!drift.length) return;
		console.error('Booking counters repaired', { eventId: event.id, drift: [...drift] });
		await recordAudit(
			tx,
			drift.map(({ id, entity, before, after }) => ({
				actorPersonId: null,
				branchId: event.branchId,
				entityType: entity,
				entityId: id,
				action: entity + '.held_count_repaired',
				diff: diffChanges({ heldCount: before }, { heldCount: after })
			}))
		);
	}
};
