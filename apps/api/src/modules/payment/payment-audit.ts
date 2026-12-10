import type { Tx } from '../../db/client';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { withLockedBooking } from '../event/booking/payment-service';
import { lockPayment, savePayment, type PaymentRow } from './repository';

export async function changePayment(
	tx: Tx,
	branchId: string,
	row: PaymentRow,
	fields: Partial<PaymentRow>,
	action: 'paid' | 'failed',
	actorPersonId = row.recordedByPersonId
) {
	const saved = await savePayment(tx, row, fields);
	await recordAudit(tx, {
		actorPersonId,
		branchId,
		entityId: row.id,
		entityType: 'payment',
		action: 'payment.' + action,
		diff: diffChanges(row, fields)
	});
	return saved;
}

export function failPendingPayment(ref: PaymentRow, providerRef?: string | null) {
	return withLockedBooking(ref.bookingId, async (tx, { event, booking }) => {
		const row = await lockPayment(tx, booking.id, ref.id);
		if (row?.status !== 'pending') return;
		await changePayment(
			tx,
			event.branchId,
			row,
			{ status: 'failed', ...(providerRef && { providerRef }) },
			'failed'
		);
	});
}
