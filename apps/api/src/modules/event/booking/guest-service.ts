import { inTransaction } from '../../../db/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../../../errors';
import { readWaitlist } from '../waitlist/estimate';
import { confirmLockedBooking } from './confirm';
import { assertGuestHash, assertGuestToken, guestTokenHash } from './guest-link';
import { bookingDetail } from './detail';
import { bookingStats, findGuestBookingRow, findPublicBookingRow } from './list-repository';
import { placeMoves } from './place-moves';
import { lockEventAndBooking, paidAmount } from './repository';
import { withBookingSlot } from './slot';
import { bookingView } from './staff-list';

async function authenticatedGuest(id: string, token?: string) {
	const hash = guestTokenHash(token);
	const [row] = await findGuestBookingRow(id);
	if (!row) throw new NotFoundError();
	assertGuestHash(row, hash);
	return row;
}

export async function getGuestBooking(id: string, token?: string) {
	const row = await authenticatedGuest(id, token);
	return bookingDetail(bookingView(row, await bookingStats([id])), true, row.adjustment);
}

export async function getGuestWaitlist(id: string, token?: string) {
	await authenticatedGuest(id, token);
	return readWaitlist(id);
}

export async function confirmGuestBooking(id: string, token?: string) {
	await withBookingSlot(() =>
		inTransaction(async (tx) => {
			const locked = await lockEventAndBooking(tx, id);
			const { booking } = locked;
			assertGuestToken(booking, token);
			if (booking.total + booking.adjustment !== 0 || booking.channel !== 'online')
				throw new ForbiddenError();
			if (booking.status === 'pending' && (!booking.holdUntil || booking.holdUntil <= new Date()))
				throw new ConflictError('error_booking_expired');
			if ((await confirmLockedBooking(tx, locked)) === 'gone')
				throw new ConflictError('error_booking_expired');
		})
	);
	return readGuestView(id);
}

async function readGuestView(id: string) {
	const [row] = await findPublicBookingRow(id);
	if (!row) throw new NotFoundError();
	return bookingDetail(bookingView(row, await bookingStats([id])), true, row.adjustment);
}

export function cancelGuestBooking(id: string, token?: string) {
	return withBookingSlot(() =>
		inTransaction(async (tx) => {
			const { event, booking } = await lockEventAndBooking(tx, id);
			assertGuestToken(booking, token);
			if (booking.status !== 'pending' && booking.status !== 'waitlisted')
				throw new ForbiddenError();
			const paid = await paidAmount(tx, id);
			if (paid > 0) throw new ForbiddenError();
			const row = await placeMoves.release(tx, event, booking, 'cancelled', new Date(), {
				paid
			});
			return { status: row.status, refundDue: row.refundDue };
		})
	);
}
