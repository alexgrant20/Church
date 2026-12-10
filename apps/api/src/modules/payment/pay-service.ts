import { config } from '../../config';
import type { Tx } from '../../db/client';
import { BusyError, ConflictError, NotFoundError } from '../../errors';
import { createdDiff } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { assertGuestToken } from '../event/booking/guest-link';
import {
	bookingBalance,
	bookingCustomer,
	withLockedBooking,
	type LockedBooking
} from '../event/booking/payment-service';
import { placeMoves } from '../event/booking/place-moves';
import type { Actor } from '../scope/actor';
import { resolvePaymentAccount, readPaymentAccountById } from '../settings/payment-account-service';
import { failPendingPayment } from './payment-audit';
import { providerFor, type PaymentProvider } from './provider';
import {
	findPayment,
	insertOpenMidtransPayment,
	lockPayment,
	openMidtransPayment,
	savePayment,
	type PaymentRow
} from './repository';

type Booker = { actor: Actor } | { token?: string };
type SnapStart = Parameters<PaymentProvider['start']>[0];
const starts = new Map<string, ReturnType<typeof startSnap>>();

async function reserve(tx: Tx, { event, booking }: LockedBooking, who: Booker) {
	if ('actor' in who) {
		if (booking.bookerPersonId !== who.actor.personId) throw new NotFoundError();
	} else assertGuestToken(booking, who.token);
	const now = new Date();
	if (booking.status !== 'pending' || !booking.holdUntil || booking.holdUntil <= now)
		throw new ConflictError('error_booking_expired');
	const expiresInMinutes = Math.floor((+booking.holdUntil - +now) / 60000);
	if (expiresInMinutes < 2) {
		await placeMoves.release(tx, event, booking, 'expired', now);
		return null;
	}
	if (event.currency !== 'IDR') throw new ConflictError('error_no_online_payment');
	const { due } = await bookingBalance(tx, booking);
	if (!Number.isSafeInteger(due) || due <= 0) throw new ConflictError('error_no_online_payment');
	const payment = await checkoutPayment(tx, { event, booking }, due);
	if (payment.redirectUrl) return { redirectUrl: payment.redirectUrl };
	const account =
		payment.paymentAccountId && (await readPaymentAccountById(payment.paymentAccountId, tx));
	if (!account) throw new ConflictError('error_no_online_payment');
	return { payment, account, expiresInMinutes, customer: await bookingCustomer(tx, booking) };
}

async function checkoutPayment(tx: Tx, { event, booking }: LockedBooking, amount: number) {
	const open = await openMidtransPayment(tx, booking.id);
	if (open?.amount === amount) return open;
	if (open) throw new ConflictError('error_no_online_payment');
	const account = await resolvePaymentAccount(event.branchId, tx);
	if (!account) throw new ConflictError('error_no_online_payment');
	const fields = {
		bookingId: booking.id,
		paymentAccountId: account.id,
		amount,
		provider: 'midtrans',
		method: 'snap',
		status: 'pending'
	} as const;
	const payment = await insertOpenMidtransPayment(tx, fields);
	if (!payment) {
		const existing = await openMidtransPayment(tx, booking.id);
		if (existing?.amount === amount) return existing;
		throw new ConflictError('error_no_online_payment');
	}
	await recordAudit(tx, {
		branchId: event.branchId,
		actorPersonId: booking.bookerPersonId,
		action: 'payment.started',
		entityId: payment.id,
		entityType: 'payment',
		diff: createdDiff(fields)
	});
	return payment;
}

async function startSnap(payment: PaymentRow, provider: PaymentProvider, args: SnapStart) {
	const latest = await findPayment(payment.id);
	if (latest?.status !== 'pending') return null;
	if (latest.redirectUrl) return { redirectUrl: latest.redirectUrl };
	const { token, redirectUrl } = await provider.start(args).catch(async () => {
		await failPendingPayment(payment);
		throw new BusyError();
	});
	return withLockedBooking(payment.bookingId, async (tx, { event, booking }) => {
		const row = await lockPayment(tx, booking.id, payment.id);
		if (booking.status !== 'pending') throw new ConflictError('error_booking_expired');
		if (row?.status !== 'pending') return null;
		if (row.redirectUrl) return { redirectUrl: row.redirectUrl };
		await savePayment(tx, row, { snapToken: token, redirectUrl });
		await recordAudit(tx, {
			branchId: event.branchId,
			actorPersonId: booking.bookerPersonId,
			action: 'payment.snap_ready',
			entityId: payment.id,
			entityType: 'payment',
			diff: createdDiff({ checkoutReady: true })
		});
		return { redirectUrl };
	});
}

async function startCheckout(bookingId: string, who: Booker) {
	const reserved = await withLockedBooking(bookingId, (tx, locked) => reserve(tx, locked, who));
	if (!reserved) throw new ConflictError('error_hold_ending');
	if ('redirectUrl' in reserved) return { redirectUrl: reserved.redirectUrl };
	const { payment, account, expiresInMinutes, customer } = reserved;
	const existing = starts.get(payment.id);
	if (existing) return existing;
	const start = startSnap(payment, providerFor(account), {
		paymentId: payment.id,
		amount: payment.amount,
		expiresInMinutes,
		finishUrl: config.BOOKING_PUBLIC_ORIGIN + '/bookings/' + bookingId + '?return=1',
		customer
	}).finally(() => starts.delete(payment.id));
	starts.set(payment.id, start);
	return start;
}

export async function startOnlinePayment(bookingId: string, who: Booker) {
	const checkout = (await startCheckout(bookingId, who)) ?? (await startCheckout(bookingId, who));
	if (!checkout) throw new ConflictError('error_booking_expired');
	return checkout;
}
