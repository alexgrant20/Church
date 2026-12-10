import { beforeEach, expect, test } from 'bun:test';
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
			path === 'adjust' ? reduction : { note: 'Refund sent' }
		);
		expect(response.status).toBe(403);
	}
});

test('adjustment supersedes Snap and a late overpayment can be marked refunded', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	const url = 'bookings/' + f.id;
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
		note: 'Refund sent'
	});
	expect(refunded.status).toBe(200);
	expect((await paymentState(f.id, order.id)).booking.refundDue).toBe(false);
	expect((await actions('booking.refunded'))[0].diff).toMatchObject({
		refundDue: { before: true, after: false },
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
