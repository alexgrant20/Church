import { adjustInput } from '@grii/shared';
import type { Tx } from '../../db/client';
import { ForbiddenError, ValidationError } from '../../errors';
import { confirmLockedBooking } from '../event/booking/guest-link';
import {
	bookingBalance,
	changeBookingForPayment,
	markRefundDue,
	refundable,
	withLockedBooking,
	type LockedBooking
} from '../event/booking/payment-service';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';
import { changePayment } from './payment-audit';
import { openMidtransPayment } from './repository';

export function withAdminBooking<T>(
	actor: Actor,
	id: string,
	work: (tx: Tx, locked: LockedBooking) => Promise<T>
) {
	const scope = getAccessibleBranchIds(actor);
	if (!scope.length) throw new ForbiddenError();
	return withLockedBooking(id, work, scope);
}

export async function supersedeSnap(tx: Tx, locked: LockedBooking, actor: Actor) {
	const row = await openMidtransPayment(tx, locked.booking.id);
	if (row)
		await changePayment(
			tx,
			locked.event.branchId,
			row,
			{ status: 'failed' },
			'failed',
			actor.personId
		);
}

export function adjustBooking(actor: Actor, bookingId: string, input: unknown) {
	const { amount, reason } = adjustInput.parse(input);
	return withAdminBooking(actor, bookingId, async (tx, { event, booking }) => {
		const total = booking.total + amount;
		if (total < 0 || !Number.isSafeInteger(total))
			throw new ValidationError({ amount: 'error_invalid' });
		const updated = await changeBookingForPayment(
			tx,
			{ event, booking },
			{ adjustment: amount, adjustmentReason: reason },
			'adjusted',
			actor.personId
		);
		const locked = { event, booking: updated };
		if (updated !== booking) await supersedeSnap(tx, locked, actor);
		const { due, paid } = await bookingBalance(tx, updated);
		const confirmed = await confirmIfCovered(tx, locked, due);
		if (due < 0) await markRefundDue(tx, locked, actor.personId);
		const settled = updated.refundDue && !refundable(updated, paid);
		if (settled)
			await changeBookingForPayment(
				tx,
				locked,
				{ refundDue: false },
				'refund_due_cleared',
				actor.personId
			);
		return {
			amountDue: due,
			status: confirmed ? ('confirmed' as const) : updated.status,
			refundDue: (updated.refundDue && !settled) || due < 0
		};
	});
}

async function confirmIfCovered(tx: Tx, locked: LockedBooking, due: number) {
	if (due <= 0 && locked.booking.status === 'pending')
		return (await confirmLockedBooking(tx, locked)) === 'confirmed';
	return false;
}
