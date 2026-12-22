import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db, inTransaction } from '../../../db/client';
import { bookings, emailOutbox } from '../../../db/schema';
import { resetDb, withTestApp } from '../../../db/test-setup';
import { runHoldsAndOffers } from '../waitlist/job';
import { cancelBooking } from './cancel';
import { adjustBooking } from '../../payment/adjust-service';
import { bookingMessage, confirmBooking } from './guest-link';
import { createBooking } from './service';
import { bookingFixture, held } from './test-fixtures';

beforeEach(resetDb);

function mails() {
	return db.select().from(emailOutbox).orderBy(emailOutbox.id);
}

function token(body: string) {
	const value = body.match(/#t=([\w-]+)/)?.[1];
	if (!value) throw new Error('Expected the token in the link fragment');
	return value;
}

async function send(id: string, route = '', secret?: string, method = 'GET') {
	return (await withTestApp()).handle(
		new Request('http://localhost/api/public/bookings/' + id + route, {
			method,
			headers: secret ? { 'X-Booking-Token': secret } : {}
		})
	);
}

test('free guest confirms by POST, with one confirmation email across retries', async () => {
	const f = await bookingFixture();
	const booking = await createBooking(null, f.event.id, f.guest(), 'one');
	expect(booking.status).toBe('pending');
	expect(booking).not.toHaveProperty('accessToken');
	const [initial] = await mails();
	const firstToken = token(initial.body);
	expect(initial.body).toContain(booking.ticketCode);
	expect((await send(booking.bookingId)).status).toBe(404);
	expect((await send(booking.bookingId, '', 'wrong')).status).toBe(404);
	expect(await (await send(booking.bookingId, '', firstToken)).json()).toMatchObject({
		status: 'pending'
	});
	expect(
		await (await send(booking.bookingId, '/confirm', firstToken, 'POST')).json()
	).toMatchObject({ status: 'confirmed' });
	const [, confirmed] = await mails();
	const newest = token(confirmed.body);
	expect(confirmed.body).toContain(booking.ticketCode);
	const [stored] = await db.select().from(bookings).where(eq(bookings.id, booking.bookingId));
	expect(confirmed.body).not.toContain(stored.accessTokenHash!.toString('hex'));
	expect(
		await (await send(booking.bookingId, '/confirm', firstToken, 'POST')).json()
	).toMatchObject({
		status: 'confirmed'
	});
	expect((await send(booking.bookingId, '', firstToken)).status).toBe(200);
	expect((await send(booking.bookingId, '', newest)).status).toBe(200);
	expect(await mails()).toHaveLength(2);
});

test('an offer rotates the token and a guest whose hold expires gets a conflict', async () => {
	const f = await bookingFixture({ capacity: 1 });
	const initial = await createBooking(null, f.event.id, f.guest(), 'one');
	const waiting = await createBooking(null, f.event.id, f.guest(), 'two');
	const first = await mails();
	const oldToken = token(first.at(-1)!.body);
	expect((await send(waiting.bookingId, '/waitlist', oldToken)).status).toBe(200);
	expect((await send(initial.bookingId, '/cancel', token(first[0].body), 'POST')).status).toBe(200);
	const offer = (await mails()).at(-1)!;
	const fresh = token(offer.body);
	expect((await send(waiting.bookingId, '', oldToken)).status).toBe(200);
	expect(await (await send(waiting.bookingId, '', fresh)).json()).toMatchObject({
		status: 'pending'
	});
	await runHoldsAndOffers(new Date(+new Date(waiting.holdUntil ?? f.now) + 11 * 60_000));
	expect((await send(waiting.bookingId, '/confirm', fresh, 'POST')).status).toBe(409);
});

test('a free member booking queues a confirmation immediately', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member();
	await db.$client`update people set email = 'member@example.test' where id = ${actor.personId}`;
	const result = await createBooking(actor, f.event.id, input, 'one');
	const [mail] = await mails();
	expect(mail).toMatchObject({ toEmail: 'member@example.test', subject: 'Booking confirmed' });
	expect(mail.body).toContain(result.ticketCode);
	expect(mail.body).toContain('General');
	expect(mail.body).not.toContain('#t=');
});

test('an expiring hold and confirmation cannot both win', async () => {
	const f = await bookingFixture({ capacity: 1 });
	let confirmed = 0;
	for (let round = 0; round < 20; round++) {
		const create = await createBooking(null, f.event.id, f.guest(), 'race' + round);
		const after = new Date(+new Date(create.holdUntil!) + 1000);
		const confirm = () => inTransaction((tx) => confirmBooking(tx, create.bookingId));
		const expire = () => runHoldsAndOffers(after);
		await Promise.all(round % 2 ? [expire(), confirm()] : [confirm(), expire()]);
		const [row] = await db.select().from(bookings).where(eq(bookings.id, create.bookingId));
		expect(['confirmed', 'expired']).toContain(row.status);
		if (row.status === 'confirmed') confirmed++;
		const count = row.status === 'confirmed' ? 1 : 0;
		expect(await held(f.event.id)).toMatchObject({ event: count, session: count, ticket: count });
		if (count) await cancelBooking(f.admin.actor, row.id, { reason: 'Reset capacity' });
	}
	expect((await mails()).filter(({ subject }) => subject === 'Booking confirmed')).toHaveLength(
		confirmed
	);
}, 20000);

test('guest links expire after two rotations', async () => {
	const f = await bookingFixture({ capacity: 1 });
	const initial = await createBooking(null, f.event.id, f.guest(), 'one');
	const waiting = await createBooking(null, f.event.id, f.guest(), 'two');
	const [hold, line] = await mails();
	await send(initial.bookingId, '/cancel', token(hold.body), 'POST');
	const offer = token((await mails()).at(-1)!.body);
	expect((await send(waiting.bookingId, '/confirm', offer, 'POST')).status).toBe(200);
	expect((await send(waiting.bookingId, '', offer)).status).toBe(200);
	expect((await send(waiting.bookingId, '', token(line.body))).status).toBe(404);
});

test('paid guest receives a usable token in the booking response', async () => {
	const f = await bookingFixture({ price: 10, account: true });
	const booking = await createBooking(null, f.event.id, f.guest(), 'one');
	const { accessToken } = booking;
	expect(accessToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
	const pending = await send(booking.bookingId, '', accessToken);
	expect(pending.status).toBe(200);
	expect(await pending.json()).toMatchObject({ canCancel: true, replay: null });
	expect((await send(booking.bookingId, '/cancel', accessToken, 'POST')).status).toBe(200);
	const cancelled = await send(booking.bookingId, '', accessToken);
	expect(cancelled.status).toBe(200);
	expect(await cancelled.json()).toMatchObject({
		canCancel: false,
		replay: { sessionId: f.session.id, people: f.guest().people, answers: [] }
	});
	const member = await f.member();
	expect(await createBooking(member.actor, f.event.id, member.input, 'two')).not.toHaveProperty(
		'accessToken'
	);
});

test('booking emails show the adjusted total in the event currency', () => {
	const { mail } = bookingMessage(
		{ id: 'one', bookerPersonId: 'member', total: 2000, adjustment: -950, ticketCode: 'ABCDEFGH' },
		'confirmed',
		{ event: 'Retreat', session: 'Morning', currency: 'SGD', paid: 0, lines: [] },
		'member@example.test'
	);
	expect(mail.body).toContain('Total: SGD\u00a010.50');
	expect(mail.body).toContain('Paid: SGD\u00a00.00');
});

test('a waitlisted guest adjusted to zero confirms by the offer link', async () => {
	const f = await bookingFixture({ capacity: 1, price: 20, account: true });
	const holder = await f.member();
	const held = await createBooking(holder.actor, f.event.id, holder.input, 'one');
	const waiting = await createBooking(null, f.event.id, f.guest(), 'two');
	await adjustBooking(f.admin.actor, waiting.bookingId, { amount: -20, reason: 'Free place' });
	await cancelBooking(holder.actor, held.bookingId, {});
	const offer = token((await mails()).at(-1)!.body);
	expect(await (await send(waiting.bookingId, '/confirm', offer, 'POST')).json()).toMatchObject({
		status: 'confirmed'
	});
});
