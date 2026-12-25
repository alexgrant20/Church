import postgres from 'postgres';
import { inTransaction, type Tx } from '../../../db/client';
import { diffChanges } from '../../audit/diff';
import { bookingNeeds, readCapacity } from './counter-repository';
import { confirmLockedBooking } from './confirm';
import { getBookingCustomer } from './mail-repository';
import { bookingAudit, fits, placeMoves } from './place-moves';
import { lockEventAndBooking, paidAmount, saveBooking, type BookingRow } from './repository';
import { withBookingSlot } from './slot';

export type LockedBooking = Awaited<ReturnType<typeof lockEventAndBooking>>;
export const lockBookingForPayment = lockEventAndBooking;

export function withLockedBooking<T>(
	id: string,
	work: (tx: Tx, locked: LockedBooking) => Promise<T>,
	scope?: Parameters<typeof lockEventAndBooking>[2]
) {
	return withBookingSlot(() =>
		inTransaction(async (tx) => work(tx, await lockEventAndBooking(tx, id, scope)))
	);
}

export async function bookingBalance(tx: Tx, booking: BookingRow) {
	const paid = await paidAmount(tx, booking.id);
	return { due: booking.total + booking.adjustment - paid, paid };
}

/** What the church holds beyond the price: everything paid once the booking no longer stands. */
export function refundable(
	{ status, total, adjustment }: Pick<BookingRow, 'status' | 'total' | 'adjustment'>,
	paid: number
) {
	const price = status === 'cancelled' || status === 'expired' ? 0 : total + adjustment;
	return Math.max(0, paid - price);
}

export async function bookingCustomer(tx: Tx, booking: BookingRow) {
	if (booking.bookerPersonId) return getBookingCustomer(tx, booking.bookerPersonId);
	return { name: booking.guestName ?? '', email: booking.guestEmail ?? '' };
}

export async function changeBookingForPayment(
	tx: Tx,
	{ event, booking }: LockedBooking,
	fields: Partial<BookingRow>,
	action: string,
	actorPersonId: string | null,
	extraDiff: object = {}
) {
	const diff = diffChanges(booking, fields);
	if (!Object.keys(diff).length) return booking;
	const updated = await saveBooking(tx, booking, fields);
	await bookingAudit(tx, event, booking, action, { ...diff, ...extraDiff }, actorPersonId);
	return updated;
}

export function markRefundDue(tx: Tx, locked: LockedBooking, actorPersonId: string | null = null) {
	return changeBookingForPayment(tx, locked, { refundDue: true }, 'refund_due', actorPersonId);
}

export async function retakePaidBooking(tx: Tx, { event, booking }: LockedBooking, due: number) {
	const needs = await bookingNeeds(tx, booking);
	if (!fits(await readCapacity(tx, event), needs)) return false;
	try {
		// A uniqueness conflict must roll back the retake without losing the recorded payment.
		await tx.transaction(async (savepoint) => {
			const retaken = await placeMoves.take(
				savepoint,
				event,
				booking,
				needs,
				'pending',
				null,
				null
			);
			await confirmLockedBooking(savepoint, { event, booking: retaken });
			if (due === 0 && retaken.refundDue)
				await changeBookingForPayment(
					savepoint,
					{ event, booking: retaken },
					{ refundDue: false },
					'refund_due_cleared',
					null
				);
		});
		return true;
	} catch (error) {
		const cause = error instanceof Error ? error.cause : undefined;
		if (
			cause instanceof postgres.PostgresError &&
			cause.constraint_name === 'booking_people_one_per_event'
		)
			return false;
		throw error;
	}
}
