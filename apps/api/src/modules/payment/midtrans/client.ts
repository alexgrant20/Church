import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { BusyError } from '../../../errors';
import type { PaymentAccount, PaymentProvider } from '../provider';

const snapResponse = z.object({
	token: z.string().min(1),
	redirect_url: z.url({ protocol: /^https$/ })
});
const statusResponse = z.object({
	order_id: z.string(),
	gross_amount: z.string(),
	currency: z.string().nullish(),
	transaction_status: z.string(),
	fraud_status: z.string().nullish(),
	transaction_id: z.string().nullish()
});

function paymentState(status: z.infer<typeof statusResponse>) {
	const { transaction_status: state, fraud_status: fraud } = status;
	if (state === 'settlement' || (state === 'capture' && fraud === 'accept')) return 'paid';
	if (['expire', 'cancel', 'deny'].includes(state)) return 'failed';
	return 'pending';
}

function expiryStart() {
	return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 19).replace('T', ' ') + ' +0700';
}

async function call<T>(url: string, schema: z.ZodType<T>, serverKey: string, body?: object) {
	try {
		const response = await fetch(url, {
			...(body && { method: 'POST', body: JSON.stringify(body) }),
			headers: {
				Authorization: 'Basic ' + Buffer.from(serverKey + ':').toString('base64'),
				Accept: 'application/json',
				'Content-Type': 'application/json'
			},
			signal: AbortSignal.timeout(8000),
			redirect: 'error'
		});
		if (response.ok) return schema.parse(await response.json());
	} catch {
		// Gateway errors can include request details that must stay out of logs.
	}
	throw new BusyError();
}

export function midtransProvider({ isProduction, serverKey }: PaymentAccount): PaymentProvider {
	const suffix = isProduction ? 'midtrans.com' : 'sandbox.midtrans.com';
	return {
		async start({ paymentId, amount, expiresInMinutes, finishUrl, customer }) {
			const body = {
				transaction_details: { order_id: paymentId, gross_amount: amount },
				customer_details: {
					first_name: customer.name,
					...(customer.email && { email: customer.email })
				},
				expiry: { start_time: expiryStart(), unit: 'minute', duration: expiresInMinutes },
				callbacks: { finish: finishUrl }
			};
			const url = 'https://app.' + suffix + '/snap/v1/transactions';
			const row = await call(url, snapResponse, serverKey, body);
			return { token: row.token, redirectUrl: row.redirect_url };
		},
		async status(orderId) {
			const url = 'https://api.' + suffix + '/v2/' + encodeURIComponent(orderId) + '/status';
			const row = await call(url, statusResponse, serverKey);
			return {
				state: paymentState(row),
				orderId: row.order_id,
				grossAmount: row.gross_amount,
				currency: row.currency ?? null,
				transactionId: row.transaction_id ?? null
			};
		}
	};
}

export const signedNotification = z.object({
	order_id: z.string(),
	status_code: z.string(),
	gross_amount: z.string(),
	signature_key: z.string()
});

export function verifySignature(body: z.infer<typeof signedNotification>, serverKey: string) {
	if (!/^[0-9a-f]{128}$/i.test(body.signature_key)) return false;
	const expected = createHash('sha512')
		.update(body.order_id + body.status_code + body.gross_amount + serverKey)
		.digest();
	return timingSafeEqual(expected, Buffer.from(body.signature_key, 'hex'));
}
