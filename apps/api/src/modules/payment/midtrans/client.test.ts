import { expect, spyOn, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { midtransProvider, verifySignature } from './client';

test('Snap sends whole rupiah, whole minutes and a token-free callback', async () => {
	const fetcher = spyOn(globalThis, 'fetch').mockResolvedValue(
		Response.json({ token: 'snap', redirect_url: 'https://example.test/pay' })
	);
	try {
		const finishUrl = 'https://example.test/bookings/abc?return=1';
		await expect(
			midtransProvider({ serverKey: 'key', isProduction: false }).start({
				paymentId: 'abc',
				amount: 1900000,
				expiresInMinutes: Math.floor(410 / 60),
				finishUrl,
				customer: { name: 'Booker', email: 'booker@example.test' }
			})
		).resolves.toEqual({ token: 'snap', redirectUrl: 'https://example.test/pay' });
		const [url, options] = fetcher.mock.calls[0];
		expect(url).toBe('https://app.sandbox.midtrans.com/snap/v1/transactions');
		expect(JSON.parse(String(options?.body))).toMatchObject({
			transaction_details: { order_id: 'abc', gross_amount: 1900000 },
			expiry: { unit: 'minute', duration: 6 },
			callbacks: { finish: finishUrl }
		});
	} finally {
		fetcher.mockRestore();
	}
});

test('signature comparison preserves the exact strings', () => {
	const signature_key = createHash('sha512').update('abc20010000.00key').digest('hex');
	const body = { order_id: 'abc', status_code: '200', gross_amount: '10000.00', signature_key };
	expect(verifySignature(body, 'key')).toBe(true);
	expect(verifySignature({ ...body, order_id: 'abd' }, 'key')).toBe(false);
	expect(verifySignature({ ...body, gross_amount: '10000' }, 'key')).toBe(false);
});
