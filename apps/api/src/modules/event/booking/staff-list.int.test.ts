import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { bookings, payments, roleAssignments } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { otherBranch, request } from '../../person/test-fixtures';
import { bookingFixture, memberCookie } from './test-fixtures';
import { createBooking } from './service';

beforeEach(resetDb);

test('staff counts, refund filter, paid and checked in', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member();
	const booking = await createBooking(actor, f.event.id, input, 'one');
	await db.$client`update bookings set refund_due = true where id = ${booking.bookingId}`;
	await db.$client`update booking_people set checked_in_at = now() where booking_id = ${booking.bookingId}`;
	await db.insert(payments).values({
		bookingId: booking.bookingId,
		status: 'paid',
		provider: 'counter',
		method: 'cash',
		amount: 12
	});
	await createBooking(null, f.event.id, f.guest(), 'two');
	const response = await request(
		'GET',
		'events/' + f.event.id + '/bookings?refundDue=true',
		f.admin.cookie
	);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		counts: { all: 2, confirmed: 1, pending: 1, refundDue: 1 },
		items: [{ id: booking.bookingId, refundDue: true, paid: 12, checkedIn: 1 }]
	});
});

test('an usher-only actor cannot list or perform admin cancellation', async () => {
	const f = await bookingFixture();
	const member = await f.member();
	const usher = await f.member();
	await db
		.insert(roleAssignments)
		.values({ personId: usher.actor.personId, branchId: f.admin.branchId, role: 'usher' });
	const cookie = await memberCookie(usher.actor.personId);
	const booking = await createBooking(member.actor, f.event.id, member.input, 'one');
	expect((await request('GET', 'events/' + f.event.id + '/bookings', cookie)).status).toBe(403);
	expect(
		(await request('POST', 'bookings/' + booking.bookingId + '/cancel', cookie, { reason: 'Test' }))
			.status
	).toBe(404);
	expect(await db.$count(bookings)).toBe(1);
});

test('only the Booker and readable staff can view, and My bookings pages by cursor', async () => {
	const f = await bookingFixture({ unique: false });
	const { actor, input } = await f.member();
	const first = await createBooking(actor, f.event.id, input, 'one');
	const second = await createBooking(actor, f.event.id, input, 'one');
	const cookie = await memberCookie(actor.personId);
	const path = 'bookings/' + first.bookingId;
	expect((await request('GET', path, f.admin.cookie)).status).toBe(200);
	expect((await request('GET', path, cookie)).status).toBe(200);
	const outsideBranch = await otherBranch();
	const outsider = await f.member();
	await db
		.insert(roleAssignments)
		.values({ personId: outsider.actor.personId, branchId: outsideBranch, role: 'branch_admin' });
	const outsideCookie = await memberCookie(outsider.actor.personId);
	expect((await request('GET', path, outsideCookie)).status).toBe(404);
	expect((await request('GET', 'events/' + f.event.id + '/bookings', outsideCookie)).status).toBe(
		404
	);
	const page = await (await request('GET', 'me/bookings?limit=1', cookie)).json();
	expect(page.items).toMatchObject([{ id: second.bookingId }]);
	const next = await (
		await request(
			'GET',
			'me/bookings?limit=1&cursor=' + encodeURIComponent(page.nextCursor),
			cookie
		)
	).json();
	expect(next).toMatchObject({ items: [{ id: first.bookingId }], nextCursor: null });
});
