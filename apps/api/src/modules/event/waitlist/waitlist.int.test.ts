import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { payments, ticketTypes } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { formatWhen } from '../../notification/when';
import { adjustBooking } from '../../payment/adjust-service';
import { setSetting } from '../../settings/service';
import { createBooking } from '../booking/service';
import { cancelBooking } from '../booking/cancel';
import { bookingFixture, held, storedNotifications } from '../booking/test-fixtures';
import { updatePart } from '../setup/parts-service';
import { checkCounters, runHoldsAndOffers } from './job';
import { getWaitlist } from './estimate';
import { callerAt } from '../../person/test-fixtures';

beforeEach(resetDb);

const later = (date: Date, minutes: number) => new Date(+date + minutes * 60_000);
const bookings = (eventId: string) => db.$client`
	select id, status, hold_until, refund_due from bookings where event_id = ${eventId}
	order by created_at, id`;

test('expiry offers the oldest fitting whole booking and a missed offer advances the line', async () => {
	const f = await bookingFixture({ capacity: 3, price: 20, account: true });
	const book = async (count: number, ip: string) => {
		const member = await f.member(count);
		await db.$client`update people set email = ${ip + '@example.test'} where id = ${member.actor.personId}`;
		return createBooking(member.actor, f.event.id, member.input, callerAt(ip), f.now);
	};
	const heldTwo = await book(2, 'one');
	await book(1, 'two');
	const older = await book(3, 'three');
	const fitting = await book(2, 'four');
	await db.$client`update bookings set hold_until = ${later(f.now, 15).toISOString()} where event_id = ${f.event.id} and id not in (${heldTwo.bookingId}, ${older.bookingId}, ${fitting.bookingId})`;
	await db.insert(payments).values({
		bookingId: heldTwo.bookingId,
		status: 'paid',
		provider: 'counter',
		method: 'cash',
		amount: 5
	});
	const tick = later(f.now, 11);
	expect(await runHoldsAndOffers(tick)).toMatchObject({ expired: 1, offered: 1 });
	const first = await bookings(f.event.id);
	expect(first.find(({ id }) => id === heldTwo.bookingId)).toMatchObject({
		status: 'expired',
		refund_due: true
	});
	expect(first.find(({ id }) => id === older.bookingId)?.status).toBe('waitlisted');
	const offer = first.find(({ id }) => id === fitting.bookingId);
	expect(offer?.status).toBe('pending');
	expect(new Date(offer?.hold_until)).toEqual(later(tick, 10));
	const [notice, ...others] = await storedNotifications();
	expect(others).toEqual([]);
	expect(notice).toMatchObject({
		kind: 'booking_offer',
		data: {
			bookingId: fitting.bookingId,
			event: 'Retreat',
			holdUntil: later(tick, 10).toISOString(),
			timezone: 'Asia/Jakarta'
		}
	});
	const [mail] = await db.$client`select to_email, subject, body from email_outbox`;
	expect(mail).toMatchObject({
		to_email: 'four@example.test',
		subject: 'Tempat tersedia: Retreat'
	});
	const deadline = formatWhen(later(tick, 10), 'Asia/Jakarta', 'id');
	expect(mail.body).toContain('\nSelesaikan sebelum ' + deadline + '.\n');
	expect(await runHoldsAndOffers(tick)).toEqual({ expired: 0, offered: 0, closed: 0 });
	expect(await runHoldsAndOffers(later(tick, 11))).toMatchObject({ expired: 2, offered: 1 });
	expect((await bookings(f.event.id)).find(({ id }) => id === older.bookingId)?.status).toBe(
		'pending'
	);
});

test('a two-place cancellation offers inside its transaction before one-place newcomers', async () => {
	const f = await bookingFixture({ capacity: 2, price: 20, account: true });
	const first = await f.member(2);
	const booking = await createBooking(first.actor, f.event.id, first.input, callerAt('one'));
	const older = await f.member(2);
	const waiting = await createBooking(older.actor, f.event.id, older.input, callerAt('two'));
	const newcomer = await f.member();
	await Promise.all([
		cancelBooking(first.actor, booking.bookingId, {}),
		createBooking(newcomer.actor, f.event.id, newcomer.input, callerAt('three'))
	]);
	expect((await bookings(f.event.id)).find(({ id }) => id === waiting.bookingId)?.status).toBe(
		'pending'
	);
	expect(await held(f.event.id)).toMatchObject({ event: 2, session: 2, ticket: 2 });
});

test('a newcomer queues before an offer when only the newcomer fits', async () => {
	const f = await bookingFixture({ capacity: 2, price: 20, account: true });
	const holder = await f.member();
	await createBooking(holder.actor, f.event.id, holder.input, callerAt('one'));
	const older = await f.member(2);
	const waiting = await createBooking(older.actor, f.event.id, older.input, callerAt('two'));
	const newcomer = await f.member();
	const offered = await createBooking(
		newcomer.actor,
		f.event.id,
		newcomer.input,
		callerAt('three')
	);
	expect(offered.status).toBe('pending');
	await db.$client`update branches set timezone = 'Asia/Makassar' where id = ${f.admin.branchId}`;
	await setSetting(f.admin.actor, 'events.holdMinutes', f.admin.branchId, 17);
	expect(await getWaitlist(older.actor, waiting.bookingId)).toMatchObject({
		position: 1,
		placesAhead: 0,
		timezone: 'Asia/Makassar',
		holdMinutes: 17
	});
	expect(
		await db.$client`select action from audit_logs where entity_id = ${offered.bookingId} and action in ('booking.waitlisted', 'booking.offered')`
	).toHaveLength(2);
});

test('raising session capacity offers, closing expires the rest, and the nightly check repairs drift', async () => {
	const f = await bookingFixture({ capacity: 1 });
	await db.$client`update events set quota = null where id = ${f.event.id}`;
	await db.$client`update ticket_types set quota = null where id = ${f.ticket.id}`;
	const guest = f.guest();
	await createBooking(null, f.event.id, guest, callerAt('one'));
	const next = await createBooking(null, f.event.id, guest, callerAt('two'));
	const last = await createBooking(null, f.event.id, guest, callerAt('three'));
	await updatePart(f.admin.actor, 'sessions', f.session.id, { capacity: 2 });
	expect((await bookings(f.event.id)).find(({ id }) => id === next.bookingId)?.status).toBe(
		'pending'
	);
	await db.$client`update events set held_count = 7 where id = ${f.event.id}`;
	await checkCounters();
	expect(await held(f.event.id)).toMatchObject({ event: 2, session: 2, ticket: 2 });
	expect(await runHoldsAndOffers(f.event.bookingClosesAt)).toMatchObject({ closed: 1, offered: 0 });
	expect((await bookings(f.event.id)).find(({ id }) => id === last.bookingId)?.status).toBe(
		'expired'
	);
});

async function fullTicket() {
	const f = await bookingFixture();
	await db.$client`update ticket_types set quota = 1 where id = ${f.ticket.id}`;
	const [open] = await db
		.insert(ticketTypes)
		.values({ eventId: f.event.id, name: 'Open', price: 0 })
		.returning();
	const holder = await f.member();
	const held = await createBooking(holder.actor, f.event.id, holder.input, callerAt('one'));
	const next = await f.member();
	const waiting = await createBooking(next.actor, f.event.id, next.input, callerAt('two'));
	expect([held.status, waiting.status]).toEqual(['confirmed', 'waitlisted']);
	return { ...f, open, holder, held, next, waiting };
}

test('no estimate while the ticket type is full and nothing is on hold', async () => {
	const f = await fullTicket();
	expect((await getWaitlist(f.next.actor, f.waiting.bookingId)).estimate).toBeNull();
});

test('a long line for a full ticket type does not block another ticket type', async () => {
	const f = await fullTicket();
	await db.$client`
		with copies as (
			insert into bookings (event_id, session_id, booker_person_id, channel, status, total, ticket_code, created_at)
			select event_id, session_id, booker_person_id, channel, status, total, 'AAAA' || translate(lpad(n::text, 4, '0'), '01', 'YZ'), created_at
			from bookings, generate_series(1, 200) n where id = ${f.waiting.bookingId} returning id, event_id
		)
		insert into booking_people (booking_id, event_id, name, ticket_type_id, price, unique_person)
		select id, event_id, 'Waiting', ${f.ticket.id}, 0, false from copies`;
	const newcomer = await f.member();
	newcomer.input.people[0].ticketTypeId = f.open.id;
	const booking = await createBooking(
		newcomer.actor,
		f.event.id,
		newcomer.input,
		callerAt('three')
	);
	expect(booking.status).toBe('confirmed');
});

test('a waitlisted booking adjusted to zero is confirmed when offered', async () => {
	const f = await bookingFixture({ capacity: 1, price: 20, account: true });
	const holder = await f.member();
	const held = await createBooking(holder.actor, f.event.id, holder.input, callerAt('one'));
	const next = await f.member();
	const waiting = await createBooking(next.actor, f.event.id, next.input, callerAt('two'));
	await adjustBooking(f.admin.actor, waiting.bookingId, { amount: -20, reason: 'Free place' });
	await cancelBooking(holder.actor, held.bookingId, {});
	const [row] = await db.$client`select status from bookings where id = ${waiting.bookingId}`;
	expect(row.status).toBe('confirmed');
});

test('a free member moved off the waitlist is told the booking is confirmed', async () => {
	const f = await fullTicket();
	await db.$client`update people set email = 'next@example.test' where id = ${f.next.actor.personId}`;
	await cancelBooking(f.admin.actor, f.held.bookingId, { reason: 'Test' });
	expect(await db.$client`select subject from email_outbox`).toMatchObject([
		{ subject: 'Pendaftaran acara terkonfirmasi: Retreat' }
	]);
	expect((await storedNotifications()).at(-1)).toMatchObject({
		personId: f.next.actor.personId,
		kind: 'booking_confirmed',
		data: { bookingId: f.waiting.bookingId }
	});
});

test('the estimate follows the holds on a full ticket type', async () => {
	const f = await fullTicket();
	const holdUntil = later(f.now, 7);
	await db.$client`update bookings set status = 'pending', hold_until = ${holdUntil.toISOString()} where id = ${f.held.bookingId}`;
	expect((await getWaitlist(f.next.actor, f.waiting.bookingId)).estimate).toBe(
		holdUntil.toISOString()
	);
});
