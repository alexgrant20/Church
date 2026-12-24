import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { createApp } from '../../../api/src/app';
import { runHoldsAndOffers } from '../../../api/src/modules/event/waitlist/job';
import { inTransaction } from '../../../api/src/db/client';
import type { Notification } from '../../../api/src/modules/notification/kinds';
import { notify } from '../../../api/src/modules/notification/service';
import { deliverDue } from '../../../api/src/modules/outbox/service';
import { providerFor, type PaymentProvider } from '../../../api/src/modules/payment/provider';
import { findPayment } from '../../../api/src/modules/payment/repository';
import { readPaymentAccountById } from '../../../api/src/modules/settings/payment-account-service';

export function testHooks(app: ReturnType<typeof createApp>) {
	if (Bun.env.NODE_ENV !== 'test' || Bun.env.PAYMENT_PROVIDER !== 'fake')
		throw new Error('Test hooks require the test payment provider');
	const checkouts = new Map<string, string>();
	const settled = new Map<string, string>();
	const fake = providerFor({ isProduction: false, serverKey: '' });
	const pending = fake.status;
	const mock: PaymentProvider = {
		async start({ paymentId, finishUrl }) {
			checkouts.set(paymentId, finishUrl);
			return { token: 'fake-' + paymentId, redirectUrl: '/api/test/fake-snap/' + paymentId };
		},
		async status(orderId) {
			const grossAmount = settled.get(orderId);
			return grossAmount
				? { state: 'paid', orderId, grossAmount, currency: 'IDR', transactionId: 'fake-' + orderId }
				: pending(orderId);
		}
	};
	// The test server has its own process and shares the fake provider across both routes.
	Object.assign(fake, mock);
	async function settle(paymentId: string) {
		const payment = await findPayment(paymentId);
		if (!payment?.paymentAccountId || payment.provider !== 'midtrans' || !checkouts.has(paymentId))
			return new Response(null, { status: 404 });
		const account = await readPaymentAccountById(payment.paymentAccountId);
		if (!account) return new Response(null, { status: 404 });
		const grossAmount = payment.amount.toFixed(2);
		const signature = createHash('sha512')
			.update(paymentId + '200' + grossAmount + account.serverKey)
			.digest('hex');
		settled.set(paymentId, grossAmount);
		const response = await app.handle(
			new Request('http://localhost/api/payments/midtrans/notify', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					order_id: paymentId,
					status_code: '200',
					gross_amount: grossAmount,
					signature_key: signature,
					transaction_status: 'settlement'
				})
			})
		);
		if (!response.ok) settled.delete(paymentId);
		return response;
	}
	const params = z.object({ paymentId: z.uuid() });
	return app.group('/test', (routes) =>
		routes
			.post('/jobs/holds', ({ body }) => runHoldsAndOffers(new Date(body.now)), {
				body: z.object({ now: z.iso.datetime({ offset: true }) })
			})
			.post(
				'/notify',
				async ({ body: { personId, kind, data } }) => {
					const notice = { personId, kind, data } as Notification & { personId: string };
					await inTransaction((tx) => notify(tx, [notice]));
					return {};
				},
				{ body: z.object({ personId: z.uuid(), kind: z.string(), data: z.unknown() }) }
			)
			.post('/payments/:paymentId/settle', ({ params }) => settle(params.paymentId), { params })
			.get(
				'/fake-snap/:paymentId',
				({ params: { paymentId } }) => {
					if (!checkouts.has(paymentId)) return new Response(null, { status: 404 });
					return new Response(
						`<!doctype html><html lang="en"><title>Fake checkout</title><form method="post"><button name="action" value="pay">Pay</button><button name="action" value="back">Back</button></form></html>`,
						{ headers: { 'content-type': 'text/html; charset=utf-8' } }
					);
				},
				{ params }
			)
			.post(
				'/fake-snap/:paymentId',
				async ({ params: { paymentId }, body }) => {
					const finishUrl = checkouts.get(paymentId);
					if (!finishUrl) return new Response(null, { status: 404 });
					if (body.action === 'pay') {
						const result = await settle(paymentId);
						if (!result.ok) return result;
					}
					return Response.redirect(finishUrl, 303);
				},
				{ params, body: z.object({ action: z.enum(['pay', 'back']) }) }
			)
	);
}

export async function drainTestMail() {
	await deliverDue(new Date());
	setTimeout(() => void drainTestMail().catch(console.error), 100).unref();
}
