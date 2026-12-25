import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import {
	bookingAddOns,
	bookingAnswers,
	eventAddOns,
	eventQuestions,
	eventSessions,
	ticketTypes
} from '../../../db/schema';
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

test.each([undefined, 1])(
	'a session or ticket type with live bookings cannot be removed (capacity %p)',
	async (capacity) => {
		const f = await bookingFixture({ capacity });
		const eventId = f.event.id;
		if (capacity) await createBooking(null, eventId, f.guest(), callerAt('one'));
		const { startsAt, endsAt } = f.session;
		const [other] = await db
			.insert(eventSessions)
			.values({ eventId, name: 'Evening', startsAt, endsAt })
			.returning();
		const [ticket] = await db
			.insert(ticketTypes)
			.values({ eventId, name: 'Other', price: 0 })
			.returning();
		const input = { ...f.guest(), sessionId: other.id };
		const booking = await createBooking(null, eventId, input, callerAt('two'));
		expect(booking.status).toBe(capacity ? 'waitlisted' : 'pending');
		const remove = (part: string) => request('DELETE', 'event-parts/' + part, f.admin.cookie);
		for (const part of ['sessions/' + other.id, 'ticket-types/' + f.ticket.id]) {
			const response = await remove(part);
			expect(response.status).toBe(409);
			expect(await response.json()).toEqual({ code: 'error_part_has_bookings' });
		}
		expect((await remove('ticket-types/' + ticket.id)).status).toBe(200);
		await cancelBooking(f.admin.actor, booking.bookingId, { reason: 'Cannot come' });
		expect((await remove('sessions/' + other.id)).status).toBe(200);
	}
);

test('add-ons run out, required questions are asked, and both are saved with the booking', async () => {
	const f = await bookingFixture({ price: 10, account: true });
	const eventId = f.event.id;
	const [addOn] = await db
		.insert(eventAddOns)
		.values({ eventId, name: 'Shirt', price: 5, stock: 1, choices: ['S', 'M'] })
		.returning();
	const [question] = await db
		.insert(eventQuestions)
		.values({ eventId, label: 'Allergies', kind: 'text', required: true })
		.returning();
	const { people, ...rest } = f.guest();
	const book = (answers: object[], choice = 'M') =>
		request('POST', 'events/' + eventId + '/bookings', '', {
			...rest,
			answers,
			people: [{ ...people[0], addOns: [{ addOnId: addOn.id, choice }] }]
		});
	const answer = { questionId: question.id, value: 'Nuts' };
	for (const refused of [await book([]), await book([answer], 'XL')])
		expect(refused.status).toBe(400);
	const response = await book([answer]);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({ status: 'pending' });
	expect(await db.select().from(bookingAddOns)).toMatchObject([
		{ addOnId: addOn.id, choice: 'M', price: 5 }
	]);
	expect(await db.select().from(bookingAnswers)).toMatchObject([answer]);
	const [stored] = await db.select().from(eventAddOns).where(eq(eventAddOns.id, addOn.id));
	expect(stored.heldCount).toBe(1);
	expect(await (await book([answer])).json()).toMatchObject({ status: 'waitlisted' });
});

test('no limit can be set below the places already taken', async () => {
	const f = await bookingFixture();
	const eventId = f.event.id;
	const [addOn] = await db
		.insert(eventAddOns)
		.values({ eventId, name: 'Bus', price: 0 })
		.returning();
	const { actor, input } = await f.member(2);
	const people = input.people.map((person) => ({ ...person, addOns: [{ addOnId: addOn.id }] }));
	await createBooking(actor, eventId, { ...input, people }, callerAt('one'));
	for (const [path, field] of [
		['events/' + eventId, 'quota'],
		['event-parts/sessions/' + f.session.id, 'capacity'],
		['event-parts/ticket-types/' + f.ticket.id, 'quota'],
		['event-parts/add-ons/' + addOn.id, 'stock']
	]) {
		const set = (value: number) => request('PATCH', path, f.admin.cookie, { [field]: value });
		const refused = await set(1);
		expect([path, refused.status]).toEqual([path, 400]);
		expect(await refused.json()).toMatchObject({ fields: { [field]: 'error_below_held' } });
		expect([path, (await set(2)).status]).toEqual([path, 200]);
	}
});

test('a member books only for people of their own household', async () => {
	const f = await bookingFixture();
	const { actor } = await f.member();
	const outsider = await f.member();
	await expect(
		createBooking(actor, f.event.id, outsider.input, callerAt('one'))
	).rejects.toMatchObject({ fields: { 'people.0.personId': 'error_not_household' } });
	expect(await held(f.event.id)).toMatchObject({ event: 0 });
});
