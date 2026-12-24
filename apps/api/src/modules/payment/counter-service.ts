import {
	counterBookingInput,
	eventUuid,
	recordPaymentInput,
	refundInput,
	type Locale,
	type RecordPaymentInput
} from '@grii/shared';
import { z } from 'zod';
import type { Tx } from '../../db/client';
import { ConflictError, CounterAmountError, ForbiddenError, ValidationError } from '../../errors';
import { createdDiff } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { placeCounterBooking, prepareCounterBooking } from '../event/booking/counter-service';
import { sendBookingMessages } from '../event/booking/messages';
import {
	bookingBalance,
	changeBookingForPayment,
	refundable,
	type LockedBooking
} from '../event/booking/payment-service';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds, getCheckInBranchIds } from '../scope/scope';
import { supersedeSnap, withAdminBooking } from './adjust-service';
import { applyPaid } from './apply-paid';
import { insertPayment } from './repository';
import { takingsRows } from './takings-repository';

async function recordCounter(
	tx: Tx,
	{ event, booking }: LockedBooking,
	actor: Actor,
	input: Omit<RecordPaymentInput, 'method'> & { method: string },
	paid: boolean
) {
	const fields = {
		...input,
		bookingId: booking.id,
		provider: 'counter',
		status: paid ? 'paid' : 'pending',
		recordedByPersonId: actor.personId,
		paidAt: paid ? new Date() : null
	} as const;
	const row = await insertPayment(tx, fields);
	await recordAudit(tx, {
		actorPersonId: actor.personId,
		branchId: event.branchId,
		entityId: row.id,
		entityType: 'payment',
		action: 'payment.recorded',
		diff: createdDiff(fields)
	});
	return row;
}

export async function counterBooking(
	actor: Actor,
	eventId: string,
	body: unknown,
	now = new Date(),
	locale: Locale = 'id'
) {
	const input = counterBookingInput.parse(body);
	eventUuid.parse(eventId);
	const { price, branchId } = await prepareCounterBooking(actor, eventId, input, now);
	const { payment } = input;
	const staffScope = getAccessibleBranchIds(actor);
	if (payment?.method === 'transfer' && staffScope !== 'all' && !staffScope.includes(branchId))
		throw new ForbiddenError();
	if ((payment?.amount ?? 0) !== price.total)
		throw new CounterAmountError({ total: price.total, lines: price.lines });
	return placeCounterBooking(actor, eventId, input, price, now, locale, async (tx, locked) => {
		if (payment) await recordCounter(tx, locked, actor, payment, true);
		await sendBookingMessages(tx, [locked.booking], 'confirmed');
		return { bookingId: locked.booking.id, ticketCode: locked.booking.ticketCode };
	});
}

export function recordPayment(actor: Actor, bookingId: string, body: unknown) {
	const input = recordPaymentInput.parse(body);
	return withAdminBooking(actor, bookingId, async (tx, locked) => {
		const { booking } = locked;
		if (booking.status !== 'pending' && booking.status !== 'confirmed')
			throw new ConflictError('error_booking_expired');
		const { due } = await bookingBalance(tx, booking);
		if (input.amount > due) throw new ValidationError({ amount: 'error_not_amount_due' });
		await supersedeSnap(tx, locked, actor);
		const row = await recordCounter(tx, locked, actor, input, false);
		const result = await applyPaid(tx, row.id);
		return { paymentId: row.id, amountDue: due - input.amount, result };
	});
}

export function markRefunded(actor: Actor, bookingId: string, body: unknown) {
	const { amount, note } = refundInput.parse(body);
	return withAdminBooking(actor, bookingId, async (tx, locked) => {
		const { booking } = locked;
		if (!booking.refundDue) throw new ConflictError();
		const { paid } = await bookingBalance(tx, booking);
		if (amount > refundable(booking, paid))
			throw new ValidationError({ amount: 'error_not_refundable' });
		// A negative payment, so every sum over payments is already net of refunds.
		await recordCounter(tx, locked, actor, { method: 'refund', amount: -amount, note }, true);
		await changeBookingForPayment(
			tx,
			locked,
			{ refundDue: false },
			'refunded',
			actor.personId,
			createdDiff({ amount, note })
		);
		return { refundDue: false };
	});
}

export function myTakings(actor: Actor, input: unknown) {
	const date = z.iso.date('error_invalid').optional().parse(input);
	const scope = getCheckInBranchIds(actor);
	if (!scope.length) throw new ForbiddenError();
	return takingsRows(actor.personId, scope, date);
}
