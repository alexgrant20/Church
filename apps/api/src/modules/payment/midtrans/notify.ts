import { eventUuid } from '@grii/shared';
import { inTransaction } from '../../../db/client';
import { ForbiddenError, NotFoundError } from '../../../errors';
import { withBookingSlot } from '../../event/booking/slot';
import { readPaymentAccountById } from '../../settings/payment-account-service';
import { applyPaid } from '../apply-paid';
import { failPendingPayment } from '../payment-audit';
import { providerFor } from '../provider';
import { findPayment } from '../repository';
import { signedNotification, verifySignature } from './client';

function amountMatches(grossAmount: string, amount: number) {
	return /^\d+(?:\.0{1,2})?$/.test(grossAmount) && Number(grossAmount) === amount;
}

export async function handleNotification(input: unknown) {
	const body = signedNotification.parse(input);
	if (!eventUuid.safeParse(body.order_id).success) throw new NotFoundError();
	const payment = await findPayment(body.order_id);
	if (payment?.provider !== 'midtrans' || !payment.paymentAccountId) throw new NotFoundError();
	const account = await readPaymentAccountById(payment.paymentAccountId);
	if (!account) throw new NotFoundError();
	if (!verifySignature(body, account.serverKey)) throw new ForbiddenError();

	const status = await providerFor(account).status(body.order_id);
	if (
		status.currency !== 'IDR' ||
		status.orderId !== payment.id ||
		!amountMatches(status.grossAmount, payment.amount)
	) {
		console.warn('Ignoring a Midtrans status that does not match its payment', {
			paymentId: payment.id
		});
		return;
	}
	if (status.state === 'paid') {
		await withBookingSlot(() =>
			inTransaction((tx) => applyPaid(tx, payment.id, status.transactionId))
		);
	}
	if (status.state === 'failed') await failPendingPayment(payment, status.transactionId);
}
