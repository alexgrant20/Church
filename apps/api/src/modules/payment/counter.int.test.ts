import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../db/client';
import { bookings, emailOutbox, payments } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { bookingFixture, held } from '../event/booking/test-fixtures';
import { otherBranch, request } from '../person/test-fixtures';
import { actions, openOrder, paymentState } from './midtrans/notify-fixtures';
import { pendingBooking, usherCookie } from './test-fixtures';

beforeEach(resetDb);

function counter(id: string, cookie: string, input: unknown) {
	return request('POST', 'events/' + id + '/counter-bookings', cookie, input);
}

test('an usher confirms a family and cash payment at a members event', async () => {
	const f = await bookingFixture({ audience: 'members', price: 950000 });
	const { input } = await f.member(2);
	const cookie = await usherCookie(f.admin.branchId);
	const response = await counter(f.event.id, cookie, {
		...input,
		payment: { amount: 1900000, method: 'cash' }
	});
	expect(response.status).toBe(200);
	const result = await response.json();
	expect(result.ticketCode).toHaveLength(8);
	const [payment] = await db.select().from(payments);
	const [booking] = await db.select().from(bookings);
	expect(booking).toMatchObject({
		id: result.bookingId,
		channel: 'counter',
		status: 'confirmed',
		holdUntil: null
	});
	expect(payment).toMatchObject({
		bookingId: booking.id,
		provider: 'counter',
		method: 'cash',
		status: 'paid',
		amount: 1900000
	});
	expect(payment.recordedByPersonId).toBe(booking.createdByPersonId);
	expect(payment.recordedByPersonId).toBeTruthy();
	expect(await held(f.event.id)).toMatchObject({ event: 2, session: 2, ticket: 2 });
	expect((await actions('booking.created'))[0].diff).toMatchObject({
		channel: { after: 'counter' }
	});
	expect((await actions('payment.recorded'))[0].actorPersonId).toBe(payment.recordedByPersonId!);
});

test.each([
	[1900000, 1800000],
	[1900000, 2000000],
	[2000000, 1900000]
])('counter total %i rejects amount %i without creating anything', async (price, amount) => {
	const f = await bookingFixture({ price });
	const { input } = await f.member();
	const response = await counter(f.event.id, await usherCookie(f.admin.branchId), {
		...input,
		payment: { amount, method: 'cash' }
	});
	expect(response.status).toBe(400);
	expect(await response.json()).toMatchObject({
		fields: { amount: 'error_not_amount_due' },
		quote: { total: price, lines: [{ price }] }
	});
	expect(await db.select().from(bookings)).toHaveLength(0);
	expect(await db.select().from(payments)).toHaveLength(0);
	expect(await actions('booking.created')).toHaveLength(0);
	expect(await held(f.event.id)).toMatchObject({ event: 0, session: 0, ticket: 0 });
});

test('a free counter guest needs neither email nor consent, and no email is sent', async () => {
	const f = await bookingFixture({ audience: 'members' });
	const input = { ...f.guest(), guest: { name: 'Guest' } };
	const response = await counter(f.event.id, await usherCookie(f.admin.branchId), input);
	expect(response.status).toBe(200);
	expect((await db.select().from(bookings))[0]).toMatchObject({
		guestEmail: null,
		consentAt: null,
		status: 'confirmed'
	});
	expect(await db.select().from(emailOutbox)).toHaveLength(0);
	expect(await db.select().from(payments)).toHaveLength(0);
});

test('counter transfer requires an admin and another branch cannot book', async () => {
	const f = await bookingFixture({ price: 10000 });
	const { input } = await f.member();
	const cookie = await usherCookie(f.admin.branchId);
	const transfer = { ...input, payment: { amount: 10000, method: 'transfer' } };
	expect((await counter(f.event.id, cookie, transfer)).status).toBe(403);
	const outside = await usherCookie(await otherBranch());
	const path = 'door/counter-events/' + f.event.id;
	expect((await request('GET', path, cookie)).status).toBe(200);
	expect((await request('GET', path, outside)).status).toBe(404);
	const register = path + '/people?sessionId=' + f.session.id + '&q=Stone';
	expect((await request('GET', register, cookie)).status).toBe(200);
	expect((await request('GET', register, outside)).status).toBe(404);
	expect((await (await request('GET', 'door/counter-events', outside)).json()).items).toEqual([]);
	expect(
		(
			await counter(f.event.id, outside, {
				...transfer,
				payment: { amount: 10000, method: 'cash' }
			})
		).status
	).toBe(404);
	expect((await counter(f.event.id, f.admin.cookie, transfer)).status).toBe(200);
});

test('full counter booking never creates a waitlist row', async () => {
	const f = await bookingFixture({ capacity: 1 });
	const cookie = await usherCookie(f.admin.branchId);
	const first = await f.member();
	const second = await f.member();
	expect((await counter(f.event.id, cookie, first.input)).status).toBe(200);
	const response = await counter(f.event.id, cookie, second.input);
	expect(response.status).toBe(409);
	expect(await response.json()).toEqual({ code: 'error_full' });
	expect(await db.select().from(bookings)).toHaveLength(1);
});

test('counter events page only through published events in the booking window', async () => {
	const first = await bookingFixture();
	const { admin, event } = first;
	const second = await bookingFixture({ admin });
	const draft = await bookingFixture({ admin });
	const future = await bookingFixture({ admin });
	const closed = await bookingFixture({ admin });
	await db.$client`update events set booking_closes_at = now() + interval '1 hour' where id in (${event.id}, ${second.event.id})`;
	await db.$client`update events set status = 'draft' where id = ${draft.event.id}`;
	await db.$client`update events set booking_opens_at = now() + interval '5 minutes' where id = ${future.event.id}`;
	await db.$client`update events set booking_closes_at = now() - interval '5 minutes' where id = ${closed.event.id}`;
	const cookie = await usherCookie(admin.branchId);
	const path = 'door/counter-events?limit=1';
	const [firstId, secondId] = [event.id, second.event.id].sort();
	const response = await request('GET', path, cookie);
	expect(response.status).toBe(200);
	const result = await response.json();
	expect(result.items).toMatchObject([{ id: firstId }]);
	expect(result.nextCursor).toBeString();
	const next = await request(
		'GET',
		path + '&cursor=' + encodeURIComponent(result.nextCursor),
		cookie
	);
	expect(next.status).toBe(200);
	expect(await next.json()).toMatchObject({ items: [{ id: secondId }], nextCursor: null });
});

test('the counter register refuses a session belonging to another event', async () => {
	const { admin, event } = await bookingFixture();
	const { session } = await bookingFixture({ admin });
	const path = 'door/counter-events/' + event.id + '/people?sessionId=' + session.id + '&q=Stone';
	expect((await request('GET', path, await usherCookie(admin.branchId))).status).toBe(404);
});

test('only the admin can record partial and final payments on an existing hold', async () => {
	const f = await pendingBooking({ price: 10000 });
	const order = await openOrder(f.id, { actor: f.actor });
	const url = 'bookings/' + f.id + '/payments';
	const first = { amount: 4000, method: 'cash' };
	expect((await request('POST', url, await usherCookie(f.admin.branchId), first)).status).toBe(403);
	expect((await request('POST', url, f.admin.cookie, first)).status).toBe(200);
	expect(await paymentState(f.id, order.id)).toMatchObject({
		booking: { status: 'pending' },
		payment: { status: 'failed' }
	});
	const excess = await request('POST', url, f.admin.cookie, { amount: 6001, method: 'qris' });
	expect(await excess.json()).toMatchObject({ fields: { amount: 'error_not_amount_due' } });
	expect(
		(await request('POST', url, f.admin.cookie, { amount: 6000, method: 'qris' })).status
	).toBe(200);
	expect((await paymentState(f.id, order.id)).booking.status).toBe('confirmed');
	expect(await actions('payment.paid')).toHaveLength(2);
});

test('an extra charge on a confirmed booking is paid in parts without a refund flag', async () => {
	const f = await pendingBooking({ price: 10000 });
	const url = 'bookings/' + f.id;
	const pay = (amount: number) =>
		request('POST', url + '/payments', f.admin.cookie, { amount, method: 'cash' });
	expect((await pay(10000)).status).toBe(200);
	expect(await (await pay(1)).json()).toMatchObject({ fields: { amount: 'error_not_amount_due' } });
	const charge = { amount: 5000, reason: 'Room upgrade' };
	const adjusted = await request('POST', url + '/adjust', f.admin.cookie, charge);
	expect(await adjusted.json()).toMatchObject({ amountDue: 5000, status: 'confirmed' });
	expect(await (await pay(2000)).json()).toMatchObject({ amountDue: 3000, result: 'partly_paid' });
	expect((await pay(3001)).status).toBe(400);
	expect(await (await pay(3000)).json()).toMatchObject({ amountDue: 0, result: 'confirmed' });
	const [row] = await db.$client`select status, refund_due from bookings where id = ${f.id}`;
	expect(row).toMatchObject({ status: 'confirmed', refund_due: false });
	await request('POST', url + '/adjust', f.admin.cookie, { ...charge, amount: 6000 });
	await request('POST', url + '/cancel', f.admin.cookie, { reason: 'Cannot come' });
	expect((await pay(1000)).status).toBe(409);
});

test('my takings group own payments by method on the branch local date', async () => {
	const f = await bookingFixture({ price: 10000 });
	const cookie = await usherCookie(f.admin.branchId);
	for (const method of ['cash', 'cash', 'qris']) {
		const { input } = await f.member();
		expect(
			(await counter(f.event.id, cookie, { ...input, payment: { amount: 10000, method } })).status
		).toBe(200);
	}
	const { input } = await f.member();
	await counter(f.event.id, f.admin.cookie, {
		...input,
		payment: { amount: 10000, method: 'cash' }
	});
	const booked = await f.member();
	const refused = { ...booked.input, payment: { amount: 10000, method: 'cash' } };
	const { bookingId } = await (await counter(f.event.id, cookie, refused)).json();
	await db.$client`update payments set status = 'failed' where booking_id = ${bookingId}`;
	await db.$client`update payments set paid_at = '2026-12-09 18:00:00+00'`;
	const response = await request('GET', 'me/takings?date=2026-12-10', cookie);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual([
		{
			branchId: f.admin.branchId,
			branchName: expect.any(String),
			currency: 'IDR',
			cash: 20000,
			qris: 10000,
			transfer: 0,
			count: 3
		}
	]);
	expect(await (await request('GET', 'me/takings?date=2026-12-09', cookie)).json()).toEqual([]);
});

test('my takings default to today and count multiple payments on one booking once', async () => {
	const f = await pendingBooking({ price: 10000 });
	const previous = await bookingFixture({ admin: f.admin, price: 5000 });
	const url = 'bookings/' + f.id + '/payments';
	expect(
		(await request('POST', url, f.admin.cookie, { method: 'cash', amount: 4000 })).status
	).toBe(200);
	expect(
		(await request('POST', url, f.admin.cookie, { method: 'qris', amount: 6000 })).status
	).toBe(200);
	const prior = await counter(previous.event.id, f.admin.cookie, {
		...previous.guest(),
		payment: { method: 'cash', amount: 5000 }
	});
	expect(prior.status).toBe(200);
	const { bookingId } = await prior.json();
	await db.$client`update payments set paid_at = now() - interval '1 day' where booking_id = ${bookingId}`;
	const response = await request('GET', 'me/takings', f.admin.cookie);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject([
		{ branchId: f.admin.branchId, currency: 'IDR', cash: 4000, qris: 6000, transfer: 0, count: 1 }
	]);
});
