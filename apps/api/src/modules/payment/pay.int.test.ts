import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { db } from '../../db/client';
import { payments } from '../../db/schema';
import { resetDb, withTestApp } from '../../db/test-setup';
import { createBooking } from '../event/booking/service';
import { getBooking } from '../event/booking/staff-list';
import { bookingFixture, held, memberCookie } from '../event/booking/test-fixtures';
import { request, callerAt } from '../person/test-fixtures';
import { adjustBooking } from './adjust-service';
import { actions } from './midtrans/notify-fixtures';
import { moveHold, pendingBooking } from './test-fixtures';

const redirectUrl = 'https://example.test/pay';
let snap: ReturnType<typeof spyOn<typeof globalThis, 'fetch'>>;
beforeEach(async () => {
	await resetDb();
	snap = spyOn(globalThis, 'fetch').mockImplementation(
		Object.assign(
			async () => {
				await Bun.sleep(20);
				return Response.json({ token: 'snap', redirect_url: redirectUrl });
			},
			{ preconnect: fetch.preconnect }
		)
	);
});
afterEach(() => {
	snap?.mockRestore();
});

test('two tabs and a later retry share the stored Snap transaction', async () => {
	const f = await pendingBooking();
	await moveHold(f.id, 410);
	const cookie = await memberCookie(f.actor.personId);
	const pay = () => request('POST', 'bookings/' + f.id + '/pay', cookie);
	const responses = await Promise.all([pay(), pay()]);
	for (const response of [...responses, await pay()]) {
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ redirectUrl });
	}
	expect(snap).toHaveBeenCalledTimes(1);
	expect(JSON.parse(String(snap.mock.calls[0][1]?.body)).expiry.duration).toBe(6);
	const rows = await db.select().from(payments);
	expect(rows).toHaveLength(1);
	expect(await actions('payment.started')).toMatchObject([
		{ entityId: rows[0].id, actorPersonId: f.actor.personId }
	]);
	expect(rows[0]).toMatchObject({
		bookingId: f.id,
		status: 'pending',
		redirectUrl,
		snapToken: 'snap'
	});
});

function snapOrderId(call: Parameters<typeof fetch>) {
	return JSON.parse(String(call[1]?.body)).transaction_details.order_id;
}

test.each(['timeout', 'non-OK response'])(
	'Pay uses a new order after a Snap %s',
	async (failure) => {
		const f = await pendingBooking();
		const cookie = await memberCookie(f.actor.personId);
		const pay = () => request('POST', 'bookings/' + f.id + '/pay', cookie);
		if (failure === 'timeout')
			snap.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'));
		else snap.mockResolvedValueOnce(new Response(null, { status: 503 }));
		const failed = await pay();
		expect(failed.status).toBe(503);
		expect(await failed.json()).toEqual({ code: 'error_busy' });
		const firstId = snapOrderId(snap.mock.calls[0]);
		const retry = await pay();
		expect(retry.status).toBe(200);
		expect(await retry.json()).toEqual({ redirectUrl });
		const secondId = snapOrderId(snap.mock.calls[1]);
		expect(secondId).not.toBe(firstId);
		expect(await db.select().from(payments).orderBy(payments.id)).toMatchObject([
			{ id: firstId, status: 'failed', snapToken: null, redirectUrl: null },
			{ id: secondId, status: 'pending', snapToken: 'snap', redirectUrl }
		]);
		expect(await actions('payment.failed')).toMatchObject([{ entityId: firstId }]);
	}
);

test('Pay retries once if an adjustment supersedes its in-flight Snap order', async () => {
	const f = await pendingBooking();
	snap.mockImplementationOnce(
		Object.assign(
			async () => {
				await adjustBooking(f.admin.actor, f.id, { amount: -100000, reason: 'Discount' });
				return Response.json({ token: 'old', redirect_url: 'https://example.test/old' });
			},
			{ preconnect: fetch.preconnect }
		)
	);
	const response = await request(
		'POST',
		'bookings/' + f.id + '/pay',
		await memberCookie(f.actor.personId)
	);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ redirectUrl });
	expect(snap).toHaveBeenCalledTimes(2);
	const [firstId, secondId] = snap.mock.calls.map(snapOrderId);
	expect(secondId).not.toBe(firstId);
	expect(await db.select().from(payments).orderBy(payments.id)).toMatchObject([
		{ id: firstId, amount: 1900000, status: 'failed', snapToken: null, redirectUrl: null },
		{ id: secondId, amount: 1800000, status: 'pending', snapToken: 'snap', redirectUrl }
	]);
	expect(await actions('payment.snap_ready')).toMatchObject([{ entityId: secondId }]);
});

test.each([
	[90, 'error_hold_ending'],
	[-1, 'error_booking_expired']
] as const)('hold with %i seconds left returns %s', async (seconds, code) => {
	const f = await pendingBooking();
	await moveHold(f.id, seconds);
	const response = await request(
		'POST',
		'bookings/' + f.id + '/pay',
		await memberCookie(f.actor.personId)
	);
	expect(response.status).toBe(409);
	expect(await response.json()).toEqual({ code });
	expect(snap).not.toHaveBeenCalled();
	if (seconds > 0)
		expect(await held(f.event.id)).toMatchObject({ event: 0, session: 0, ticket: 0 });
});

test('SGD cannot start online payment', async () => {
	const f = await pendingBooking();
	await db.$client`update events set currency = 'SGD' where id = ${f.event.id}`;
	const response = await request(
		'POST',
		'bookings/' + f.id + '/pay',
		await memberCookie(f.actor.personId)
	);
	expect(response.status).toBe(409);
	expect(await response.json()).toEqual({ code: 'error_no_online_payment' });
});

test('a hold too short for Snap releases its place to the waitlist', async () => {
	const f = await pendingBooking({ capacity: 1 });
	const next = await f.member();
	const waiting = await createBooking(next.actor, f.event.id, next.input, callerAt('waitlist'));
	expect(waiting.status).toBe('waitlisted');
	await moveHold(f.id, 90);
	const response = await request(
		'POST',
		'bookings/' + f.id + '/pay',
		await memberCookie(f.actor.personId)
	);
	expect(response.status).toBe(409);
	expect(await response.json()).toEqual({ code: 'error_hold_ending' });
	expect((await getBooking(f.actor, f.id)).status).toBe('expired');
	expect((await getBooking(next.actor, waiting.bookingId)).status).toBe('pending');
	expect(await held(f.event.id)).toMatchObject({ event: 1, session: 1, ticket: 1 });
	expect(snap).not.toHaveBeenCalled();
});

test('guest payment requires the booking token', async () => {
	const f = await bookingFixture({ price: 10000, account: true });
	const booking = await createBooking(null, f.event.id, f.guest(), callerAt('guest'));
	const app = await withTestApp();
	const pay = (token: string) =>
		app.handle(
			new Request('http://localhost/api/public/bookings/' + booking.bookingId + '/pay', {
				method: 'POST',
				headers: { 'X-Booking-Token': token }
			})
		);
	expect((await pay('a'.repeat(43))).status).toBe(404);
	const response = await pay(booking.accessToken!);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ redirectUrl });
	expect(snap).toHaveBeenCalledTimes(1);
});
