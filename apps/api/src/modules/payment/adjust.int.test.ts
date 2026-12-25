import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../db/client';
import { resetDb } from '../../db/test-setup';
import { request, otherBranch } from '../person/test-fixtures';
import { adjustBooking } from './adjust-service';
import { actions, openOrder, paymentState, settle } from './midtrans/notify-fixtures';
import { pendingBooking, usherCookie } from './test-fixtures';

beforeEach(resetDb);
const reduction = { amount: -100000, reason: 'Discount agreed at the counter' };

test('an usher and an admin of another branch cannot adjust or mark refunded', async () => {
	const f = await pendingBooking();
	const usher = await usherCookie(f.admin.branchId);
	const outside = {
		...f.admin.actor,
		roles: [{ role: 'branch_admin' as const, branchId: await otherBranch() }]
	};
	await expect(adjustBooking(outside, f.id, reduction)).rejects.toMatchObject({
		code: 'error_not_found'
	});
	for (const path of ['adjust', 'refunded']) {
		const response = await request(
			'POST',
			'bookings/' + f.id + '/' + path,
			usher,
			path === 'adjust' ? reduction : { amount: 1, note: 'Refund sent' }
		);
		expect(response.status).toBe(403);
	}
});

test('adjustment supersedes Snap and a late overpayment can be marked refunded', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const url = 'bookings/' + f.id;
	const below = await request('POST', url + '/adjust', f.admin.cookie, {
		...reduction,
		amount: -1900001
	});
	expect(below.status).toBe(400);
	expect(await below.json()).toMatchObject({ fields: { amount: 'error_invalid' } });
	const response = await request('POST', url + '/adjust', f.admin.cookie, reduction);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({ amountDue: 1800000 });
	expect((await paymentState(f.id, order.id)).payment.status).toBe('failed');
	const [audit] = await actions('booking.adjusted');
	expect(audit.diff).toEqual({
		adjustment: { before: 0, after: reduction.amount },
		adjustmentReason: { before: null, after: reduction.reason }
	});
	await settle(order);
	expect(await paymentState(f.id, order.id)).toMatchObject({
		booking: { status: 'confirmed', refundDue: true },
		payment: { status: 'paid' }
	});
	const refunded = await request('POST', url + '/refunded', f.admin.cookie, {
		amount: 100000,
		note: 'Refund sent'
	});
	expect(refunded.status).toBe(200);
	expect((await paymentState(f.id, order.id)).booking.refundDue).toBe(false);
	expect((await actions('booking.refunded'))[0].diff).toMatchObject({
		refundDue: { before: true, after: false },
		amount: { after: 100000 },
		note: { after: 'Refund sent' }
	});
});

test('reducing the balance to zero confirms the pending booking', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const response = await request('POST', 'bookings/' + f.id + '/adjust', f.admin.cookie, {
		amount: -1900000,
		reason: 'Complimentary ticket'
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({ amountDue: 0, status: 'confirmed' });
	expect(await paymentState(f.id, order.id)).toMatchObject({
		booking: { status: 'confirmed', refundDue: false },
		payment: { status: 'failed' }
	});
});

async function paidBooking() {
	const f = await pendingBooking({ price: 10000 });
	const url = 'bookings/' + f.id;
	const post = (path: string, body: object) =>
		request('POST', url + '/' + path, f.admin.cookie, body);
	const adjust = (amount: number) => post('adjust', { amount, reason: 'Price change' });
	const refund = (amount: number) => post('refunded', { amount, note: 'Sent by bank' });
	const detail = async () =>
		(await request('GET', 'events/' + f.event.id + '/' + url, f.admin.cookie)).json();
	expect((await post('payments', { amount: 10000, method: 'cash' })).status).toBe(200);
	return { ...f, post, adjust, refund, detail };
}

test('a stored refund lowers the paid amount, so a later price rise asks for the full difference', async () => {
	const f = await paidBooking();
	await f.adjust(-4000);
	expect(await f.detail()).toMatchObject({ paid: 10000, due: 0, refundable: 4000 });
	const excess = await f.refund(4001);
	expect(await excess.json()).toMatchObject({ fields: { amount: 'error_not_refundable' } });
	expect((await f.refund(0)).status).toBe(400);
	expect((await f.refund(4000)).status).toBe(200);
	expect((await f.refund(4000)).status).toBe(409);
	const after = await f.detail();
	expect(after).toMatchObject({ paid: 6000, due: 0, refundable: 0, refundDue: false });
	expect(after.payments.at(-1)).toMatchObject({
		method: 'refund',
		amount: -4000,
		status: 'paid',
		note: 'Sent by bank'
	});
	expect(await (await f.adjust(0)).json()).toMatchObject({ amountDue: 4000 });
});

test('a cancelled booking can be refunded up to everything paid', async () => {
	const f = await paidBooking();
	await f.post('cancel', { reason: 'Cannot come' });
	expect(await f.detail()).toMatchObject({ refundDue: true, refundable: 10000 });
	expect((await f.refund(10001)).status).toBe(400);
	expect((await f.refund(7000)).status).toBe(200);
	expect(await f.detail()).toMatchObject({ paid: 3000, refundDue: false });
});

test('raising the price back clears a refund that is no longer due', async () => {
	const f = await paidBooking();
	await f.adjust(-4000);
	expect(await (await f.adjust(1000)).json()).toMatchObject({ amountDue: 1000, refundDue: false });
	expect(await f.detail()).toMatchObject({ refundDue: false, due: 1000 });
	expect(await actions('booking.refund_due_cleared')).toHaveLength(1);
});

test('a refund is not counted in the takings of the admin who recorded it', async () => {
	const f = await paidBooking();
	const other = await pendingBooking({ admin: f.admin, price: 5000, account: false });
	await request('POST', 'bookings/' + other.id + '/payments', f.admin.cookie, {
		amount: 5000,
		method: 'cash'
	});
	await f.post('cancel', { reason: 'Cannot come' });
	await db.$client`update payments set paid_at = now() - interval '3 days' where booking_id = ${f.id}`;
	await f.refund(10000);
	expect(await (await request('GET', 'me/takings', f.admin.cookie)).json()).toMatchObject([
		{ cash: 5000, count: 1 }
	]);
});
