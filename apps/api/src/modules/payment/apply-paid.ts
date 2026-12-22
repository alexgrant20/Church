import type { Tx } from '../../db/client';
import { NotFoundError } from '../../errors';
import {
	bookingBalance,
	lockBookingForPayment,
	markRefundDue,
	retakePaidBooking,
	type LockedBooking
} from '../event/booking/payment-service';
import { confirmLockedBooking } from '../event/booking/guest-link';
import { changePayment } from './payment-audit';
import { findPayment, lockPayment } from './repository';

type PaidResult = 'confirmed' | 'partly_paid' | 'refund_due' | 'already';

export async function applyPaid(
	tx: Tx,
	paymentId: string,
	providerRef?: string | null
): Promise<PaidResult> {
	const ref = await findPayment(paymentId, tx);
	if (!ref) throw new NotFoundError();
	const locked = await lockBookingForPayment(tx, ref.bookingId);
	const payment = await lockPayment(tx, locked.booking.id, paymentId);
	if (!payment) throw new NotFoundError();
	if (payment.status === 'paid') return 'already';
	await changePayment(
		tx,
		locked.event.branchId,
		payment,
		{
			status: 'paid',
			paidAt: new Date(),
			...(providerRef && { providerRef })
		},
		'paid'
	);
	return applyToBooking(tx, locked);
}

async function applyToBooking(tx: Tx, locked: LockedBooking): Promise<PaidResult> {
	const { booking } = locked;
	const { due } = await bookingBalance(tx, booking);
	// Money within the balance of a confirmed booking pays an extra charge; only the excess is a refund.
	if (booking.status === 'confirmed' && due >= 0) return due > 0 ? 'partly_paid' : 'confirmed';
	let confirmed = false;
	if (booking.status === 'pending') {
		if (due > 0) return 'partly_paid';
		confirmed = (await confirmLockedBooking(tx, locked)) === 'confirmed';
	}
	if (booking.status === 'expired' && due <= 0)
		confirmed = await retakePaidBooking(tx, locked, due);
	if (confirmed && due === 0) return 'confirmed';
	await markRefundDue(tx, locked);
	return 'refund_due';
}
