import type { Tx } from '../../../db/client';
import { sendBookingMessages } from './messages';
import type { LockedBooking } from './payment-service';
import { placeMoves } from './place-moves';
import { lockEventAndBooking } from './repository';

export async function confirmBooking(
	tx: Tx,
	bookingId: string
): Promise<'confirmed' | 'already' | 'gone'> {
	return confirmLockedBooking(tx, await lockEventAndBooking(tx, bookingId));
}

export async function confirmLockedBooking(
	tx: Tx,
	{ event, booking }: LockedBooking
): Promise<'confirmed' | 'already' | 'gone'> {
	if (booking.status === 'confirmed') return 'already';
	if (booking.status !== 'pending') return 'gone';
	const confirmed = await placeMoves.confirm(tx, event, booking);
	await sendBookingMessages(tx, [confirmed], 'confirmed');
	return 'confirmed';
}
