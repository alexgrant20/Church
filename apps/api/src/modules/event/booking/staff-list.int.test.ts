import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { bookings, payments, roleAssignments } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { otherBranch, request, callerAt } from '../../person/test-fixtures';
import { bookingFixture, memberCookie } from './test-fixtures';
import { createBooking } from './service';

beforeEach(resetDb);

test('staff counts, refund filter, paid and checked in', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member();
	const booking = await createBooking(actor, f.event.id, input, callerAt('one'));
	await db.$client`update bookings set refund_due = true where id = ${booking.bookingId}`;
	await db.$client`update booking_people set checked_in_at = now() where booking_id = ${booking.bookingId}`;
	await db.insert(payments).values({
		bookingId: booking.bookingId,
		status: 'paid',
		provider: 'counter',
		method: 'cash',
		amount: 12
	});
	await createBooking(null, f.event.id, f.guest(), callerAt('two'));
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
	const booking = await createBooking(member.actor, f.event.id, member.input, callerAt('one'));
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
	const first = await createBooking(actor, f.event.id, input, callerAt('one'));
	const second = await createBooking(actor, f.event.id, input, callerAt('one'));
	const stranger = await f.member();
	await createBooking(stranger.actor, f.event.id, stranger.input, callerAt('one'));
	const cookie = await memberCookie(actor.personId);
	const path = 'bookings/' + first.bookingId;
	const staffDetail = await request('GET', path, f.admin.cookie);
	expect(staffDetail.status).toBe(200);
	expect(await staffDetail.json()).toMatchObject({ replay: null, canCancel: false });
	expect((await request('GET', path, cookie)).status).toBe(200);
	const outsideBranch = await otherBranch();
	const outsider = await f.member();
	await db
		.insert(roleAssignments)
		.values({ personId: outsider.actor.personId, branchId: outsideBranch, role: 'branch_admin' });
	const outsideCookie = await memberCookie(outsider.actor.personId);
	const staffPath = 'events/' + f.event.id + '/bookings/' + first.bookingId;
	expect(await (await request('GET', staffPath, f.admin.cookie)).json()).toMatchObject({
		id: first.bookingId,
		attendees: [{ name: 'Alex Stone', ticket: 'General', price: 0 }],
		payments: []
	});
	for (const suffix of ['', '/adjustments']) {
		expect((await request('GET', staffPath + suffix, outsideCookie)).status).toBe(404);
		expect((await request('GET', staffPath + suffix, cookie)).status).toBe(403);
	}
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

test('an unpaid booking can be cancelled without a reason only by its booker', async () => {
	const f = await bookingFixture({ price: 20, account: true });
	const owner = await f.member();
	await db.insert(roleAssignments).values({
		personId: owner.actor.personId,
		branchId: f.admin.branchId,
		role: 'branch_admin'
	});
	const booking = await createBooking(owner.actor, f.event.id, owner.input, callerAt('one'));
	const cookie = await memberCookie(owner.actor.personId);
	const path = 'bookings/' + booking.bookingId;
	expect(await (await request('GET', path, f.admin.cookie)).json()).toMatchObject({
		canCancel: false,
		replay: null
	});
	expect(await (await request('GET', path, cookie)).json()).toMatchObject({
		canCancel: true,
		replay: null
	});
	const missingReason = await request('POST', path + '/cancel', f.admin.cookie, {});
	expect(missingReason.status).toBe(400);
	expect(await missingReason.json()).toMatchObject({ fields: { reason: 'error_required' } });
	const cancelled = await request('POST', path + '/cancel', cookie, {});
	expect(cancelled.status).toBe(200);
	expect(await cancelled.json()).toMatchObject({ status: 'cancelled' });
	expect(await (await request('GET', path, cookie)).json()).toMatchObject({
		canCancel: false,
		replay: owner.input
	});
	expect(await (await request('GET', path, f.admin.cookie)).json()).toMatchObject({
		canCancel: false,
		replay: null
	});
});

test('My bookings separates sessions that have ended from sessions still in progress', async () => {
	const f = await bookingFixture();
	const past = await bookingFixture({ admin: f.admin });
	const upcoming = await bookingFixture({ admin: f.admin });
	const { actor, input } = await f.member();
	const cookie = await memberCookie(actor.personId);
	const current = await createBooking(actor, f.event.id, input, callerAt('one'));
	const ended = await createBooking(
		actor,
		past.event.id,
		{
			...input,
			sessionId: past.session.id,
			people: [{ ...input.people[0], ticketTypeId: past.ticket.id }]
		},
		callerAt('two')
	);
	const future = await createBooking(
		actor,
		upcoming.event.id,
		{
			...input,
			sessionId: upcoming.session.id,
			people: [{ ...input.people[0], ticketTypeId: upcoming.ticket.id }]
		},
		callerAt('three')
	);
	await db.$client`update event_sessions set starts_at = now() - interval '2 hours' where id in (${f.session.id}, ${past.session.id})`;
	await db.$client`update event_sessions set ends_at = now() - interval '1 hour' where id = ${past.session.id}`;
	for (const [when, expected] of [
		['upcoming', [current.bookingId, future.bookingId]],
		['past', [ended.bookingId]]
	] as const) {
		const response = await request('GET', 'me/bookings?when=' + when, cookie);
		expect(response.status).toBe(200);
		const { items, nextCursor } = await response.json();
		expect(items.map(({ id }: { id: string }) => id)).toEqual(expected);
		expect(nextCursor).toBeNull();
	}
});

test('My bookings list the nearest coming session first and say where it is', async () => {
	const f = await bookingFixture({ unique: false });
	const { actor, input } = await f.member();
	const [later] = await db.$client`insert into event_sessions
		(event_id, name, starts_at, ends_at, location)
		select event_id, 'Later', starts_at + interval '1 day', ends_at + interval '1 day', 'Hall B'
		from event_sessions where id = ${input.sessionId} returning id`;
	const near = await createBooking(actor, f.event.id, input, callerAt('one'));
	const far = await createBooking(
		actor,
		f.event.id,
		{ ...input, sessionId: later.id },
		callerAt('one')
	);
	const cookie = await memberCookie(actor.personId);
	const ids: string[] = [];
	let cursor = '';
	do {
		const page = await (
			await request('GET', 'me/bookings?when=upcoming&limit=1' + cursor, cookie)
		).json();
		ids.push(...page.items.map(({ id }: { id: string }) => id));
		cursor = page.nextCursor ? '&cursor=' + encodeURIComponent(page.nextCursor) : '';
	} while (cursor);
	expect(ids).toEqual([near.bookingId, far.bookingId]);
	expect(await (await request('GET', 'bookings/' + far.bookingId, cookie)).json()).toMatchObject({
		location: 'Hall B',
		refundable: 0
	});
});
