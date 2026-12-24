import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { request, callerAt } from '../../person/test-fixtures';
import { removeEvent } from '../setup/event-service';
import { createBooking } from './service';
import { cancelBooking } from './cancel';
import { bookingFixture, held } from './test-fixtures';

beforeEach(resetDb);

test('three free household places confirm and increment all counters', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member(3);
	expect(await createBooking(actor, f.event.id, input, callerAt('one'))).toMatchObject({
		status: 'confirmed',
		holdUntil: null
	});
	expect(await held(f.event.id)).toMatchObject({ event: 3, session: 3, ticket: 3 });
	await expect(removeEvent(f.admin.actor, f.event.id)).rejects.toMatchObject({
		code: 'error_event_has_bookings'
	});
});

test.each([2, 20])('%i concurrent callers cannot exceed available places', async (count) => {
	const capacity = count === 2 ? 1 : 5;
	const f = await bookingFixture({ capacity });
	const members = await Promise.all(Array.from({ length: count }, () => f.member()));
	const results = await Promise.all(
		members.map(({ actor, input }, i) =>
			createBooking(actor, f.event.id, input, callerAt('ip' + i))
		)
	);
	expect(results.filter(({ status }) => status === 'confirmed')).toHaveLength(capacity);
	expect(results.filter(({ status }) => status === 'waitlisted')).toHaveLength(count - capacity);
	expect(await held(f.event.id)).toMatchObject({
		event: capacity,
		session: capacity,
		ticket: capacity
	});
});

test('duplicate people give field errors and are allowed when the setting is off', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member();
	await createBooking(actor, f.event.id, input, callerAt('one'));
	await expect(createBooking(actor, f.event.id, input, callerAt('one'))).rejects.toMatchObject({
		fields: { 'people.0.personId': 'error_already_booked' }
	});
	const other = await bookingFixture({ unique: false, admin: f.admin });
	const member = await other.member();
	await createBooking(member.actor, other.event.id, member.input, callerAt('two'));
	expect(
		(await createBooking(member.actor, other.event.id, member.input, callerAt('two'))).status
	).toBe('confirmed');
});

test('a paid booking gets a ten minute hold and the booker can release it', async () => {
	const f = await bookingFixture({ price: 10, account: true });
	const { actor, input } = await f.member();
	const booking = await createBooking(actor, f.event.id, input, callerAt('one'), f.now);
	expect(booking).toMatchObject({
		status: 'pending',
		holdUntil: new Date(+f.now + 600000).toISOString()
	});
	await cancelBooking(actor, booking.bookingId, {});
	expect(await held(f.event.id)).toMatchObject({ event: 0, session: 0, ticket: 0 });
});

test.each([
	{ account: false, currency: 'IDR' },
	{ account: true, currency: 'SGD' }
])('paid online booking needs an eligible payment account %o', async (options) => {
	const f = await bookingFixture({ ...options, price: 10 });
	const { actor, input } = await f.member();
	await expect(createBooking(actor, f.event.id, input, callerAt('one'))).rejects.toMatchObject({
		code: 'error_no_online_payment'
	});
	expect(await held(f.event.id)).toMatchObject({ event: 0, session: 0, ticket: 0 });
});

test('gates guest bookings by audience, consent and event/IP limits', async () => {
	const f = await bookingFixture({ audience: 'members' });
	await expect(createBooking(null, f.event.id, f.guest(), callerAt('one'))).rejects.toMatchObject({
		code: 'error_members_only'
	});
	await db.$client`update events set audience = 'public' where id = ${f.event.id}`;
	const guest = f.guest();
	await expect(
		createBooking(
			null,
			f.event.id,
			{ ...guest, guest: { ...guest.guest, consent: false } },
			callerAt('one')
		)
	).rejects.toMatchObject({
		issues: [expect.objectContaining({ path: ['guest', 'consent'], message: 'error_required' })]
	});
	for (let i = 0; i < 3; i++) await createBooking(null, f.event.id, guest, callerAt('one'));
	await expect(createBooking(null, f.event.id, guest, callerAt('one'))).rejects.toMatchObject({
		code: 'error_too_many_bookings'
	});
});

test('the eleventh attempt per minute is rejected and the window resets', async () => {
	const f = await bookingFixture();
	for (let i = 0; i < 10; i++) {
		await createBooking(null, f.event.id, f.guest(), callerAt('one')).catch(() => {});
	}
	await expect(createBooking(null, f.event.id, f.guest(), callerAt('one'))).rejects.toMatchObject({
		code: 'error_too_many_attempts'
	});
	await db.$client`update ip_throttles set window_started_at = now() - interval '61 seconds'`;
	await expect(createBooking(null, f.event.id, f.guest(), callerAt('one'))).rejects.toMatchObject({
		code: 'error_too_many_bookings'
	});
});

test('a signed-in Booker has a separate attempt limit across visitor addresses', async () => {
	const f = await bookingFixture({ unique: false });
	const { actor, input } = await f.member();
	const attempts = await Promise.allSettled(
		Array.from({ length: 11 }, (_, number) =>
			createBooking(actor, f.event.id, input, callerAt('ip' + number))
		)
	);
	expect(attempts.filter(({ status }) => status === 'fulfilled')).toHaveLength(10);
	expect(attempts.find(({ status }) => status === 'rejected')).toMatchObject({
		reason: { code: 'error_too_many_attempts' }
	});
});

test('unpublishing an event with a live booking returns a conflict', async () => {
	const f = await bookingFixture();
	await createBooking(null, f.event.id, f.guest(), callerAt('one'));
	const response = await request('POST', 'events/' + f.event.id + '/unpublish', f.admin.cookie);
	expect(response.status).toBe(409);
	expect(await response.json()).toMatchObject({ code: 'error_event_has_bookings' });
});
