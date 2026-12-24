import { beforeEach, expect, spyOn, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { createBooking } from '../../event/booking/service';
import { getGuestBooking } from '../../event/booking/guest-service';
import { bookingFixture, storedNotifications } from '../../event/booking/test-fixtures';
import { pendingBooking } from '../test-fixtures';
import { actions, notice, notify, openOrder, paymentState } from './notify-fixtures';
import { callerAt } from '../../person/test-fixtures';

beforeEach(resetDb);

test('verified settlement pays once, queues confirmation and keeps both guest links usable', async () => {
	const f = await bookingFixture({ price: 10000, account: true });
	const { bookingId: id, accessToken } = await createBooking(
		null,
		f.event.id,
		f.guest(),
		callerAt('guest')
	);
	const order = await openOrder(id, { token: accessToken! });
	const body = notice(order);
	const { response, statusCalls } = await notify(body);
	expect(response.status).toBe(200);
	expect(statusCalls[0][0]).toBe('https://api.sandbox.midtrans.com/v2/' + order.id + '/status');
	const state = await paymentState(id, order.id);
	expect(state.payment).toMatchObject({ status: 'paid', providerRef: body.transaction_id });
	expect(state.booking).toMatchObject({ status: 'confirmed', refundDue: false });
	const [mail] =
		await db.$client`select body from email_outbox where subject = 'Pendaftaran acara terkonfirmasi: Retreat'`;
	const nextToken = String(mail.body).split('#t=')[1];
	expect(nextToken).not.toBe(accessToken!);
	for (const token of [accessToken, nextToken])
		expect((await getGuestBooking(id, token)).status).toBe('confirmed');
	expect(await actions('payment.paid')).toHaveLength(1);
	expect((await notify(body)).response.status).toBe(200);
	expect(await actions('payment.paid')).toHaveLength(1);
	expect(
		await db.$client`select id from email_outbox where subject = 'Pendaftaran acara terkonfirmasi: Retreat'`
	).toHaveLength(1);
});

test('a payment of a member reported twice tells the member once', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	expect(await storedNotifications()).toEqual([]);
	for (let i = 0; i < 2; i++) expect((await notify(notice(order))).response.status).toBe(200);
	expect(await storedNotifications()).toEqual([
		{
			personId: f.actor.personId,
			kind: 'booking_confirmed',
			data: { bookingId: f.id, event: 'Retreat' }
		}
	]);
});

test('forged signature returns 403 before asking for status and changes nothing', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const before = await paymentState(f.id, order.id);
	const { response, statusCalls } = await notify({
		...notice(order),
		signature_key: '0'.repeat(128)
	});
	expect(response.status).toBe(403);
	expect(statusCalls).toHaveLength(0);
	expect(await paymentState(f.id, order.id)).toEqual(before);
	expect(await actions('payment.paid')).toHaveLength(0);
});

test.each([
	{ transaction_status: 'pending' },
	{ gross_amount: '100.00' },
	{ order_id: randomUUID() },
	{ transaction_status: 'capture', fraud_status: 'challenge' }
])('verified status %o cannot confirm the booking', async (override) => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const body = notice(order);
	const before = await paymentState(f.id, order.id);
	expect((await notify(body, { ...body, ...override })).response.status).toBe(200);
	expect(await paymentState(f.id, order.id)).toEqual(before);
});

test('expiry only fails the payment and duplicate expiry does not re-audit', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const before = await paymentState(f.id, order.id);
	const body = notice(order, { transaction_status: 'expire' });
	for (let i = 0; i < 2; i++) expect((await notify(body)).response.status).toBe(200);
	const after = await paymentState(f.id, order.id);
	expect(after.payment).toMatchObject({ status: 'failed', providerRef: body.transaction_id });
	expect(after.booking).toEqual(before.booking);
	expect(await actions('payment.failed')).toHaveLength(1);
});

test('a verified status in another currency is ignored and logged with only the payment ID', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const body = notice(order);
	const before = await paymentState(f.id, order.id);
	const warn = spyOn(console, 'warn').mockImplementation(() => {});
	try {
		const { response } = await notify(body, { ...body, currency: 'USD' });
		expect(response.status).toBe(200);
		expect(await paymentState(f.id, order.id)).toEqual(before);
		expect(warn.mock.calls).toEqual([[expect.any(String), { paymentId: order.id }]]);
	} finally {
		warn.mockRestore();
	}
});

test('unknown order returns 404', async () => {
	const { response, statusCalls } = await notify(notice({ id: randomUUID(), amount: 1 }));
	expect(response.status).toBe(404);
	expect(statusCalls).toHaveLength(0);
});

test('accepted capture uses the verified transaction reference', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const body = notice(order, { transaction_status: 'capture' });
	const transaction_id = randomUUID();
	const { response } = await notify(body, { ...body, transaction_id, fraud_status: 'accept' });
	expect(response.status).toBe(200);
	expect((await paymentState(f.id, order.id)).payment).toMatchObject({
		status: 'paid',
		providerRef: transaction_id
	});
});
