import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { payments } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { setSetting } from '../../settings/service';
import { createBooking } from '../booking/service';
import { cancelBooking } from '../booking/cancel';
import { bookingFixture, held } from '../booking/test-fixtures';
import { updatePart } from '../setup/parts-service';
import { checkCounters, runHoldsAndOffers } from './job';
import { getWaitlist } from './estimate';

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
		return createBooking(member.actor, f.event.id, member.input, ip, f.now);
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
	expect(await db.$client`select id from email_outbox where subject like '%offer%'`).toHaveLength(
		1
	);
	expect(await runHoldsAndOffers(tick)).toEqual({ expired: 0, offered: 0, closed: 0 });
	expect(await runHoldsAndOffers(later(tick, 11))).toMatchObject({ expired: 2, offered: 1 });
	expect((await bookings(f.event.id)).find(({ id }) => id === older.bookingId)?.status).toBe(
		'pending'
	);
});

test('a two-place cancellation offers inside its transaction before one-place newcomers', async () => {
	const f = await bookingFixture({ capacity: 2, price: 20, account: true });
	const first = await f.member(2);
	const booking = await createBooking(first.actor, f.event.id, first.input, 'one');
	const older = await f.member(2);
	const waiting = await createBooking(older.actor, f.event.id, older.input, 'two');
	const newcomer = await f.member();
	await Promise.all([
		cancelBooking(first.actor, booking.bookingId, {}),
		createBooking(newcomer.actor, f.event.id, newcomer.input, 'three')
	]);
	expect((await bookings(f.event.id)).find(({ id }) => id === waiting.bookingId)?.status).toBe(
		'pending'
	);
	expect(await held(f.event.id)).toMatchObject({ event: 2, session: 2, ticket: 2 });
});

test('a newcomer queues before an offer when only the newcomer fits', async () => {
	const f = await bookingFixture({ capacity: 2, price: 20, account: true });
	const holder = await f.member();
	await createBooking(holder.actor, f.event.id, holder.input, 'one');
	const older = await f.member(2);
	const waiting = await createBooking(older.actor, f.event.id, older.input, 'two');
	const newcomer = await f.member();
	const offered = await createBooking(newcomer.actor, f.event.id, newcomer.input, 'three');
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
	await createBooking(null, f.event.id, guest, 'one');
	const next = await createBooking(null, f.event.id, guest, 'two');
	const last = await createBooking(null, f.event.id, guest, 'three');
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
