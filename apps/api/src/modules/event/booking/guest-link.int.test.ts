import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db, inTransaction } from '../../../db/client';
import { accounts, bookings, emailOutbox, people } from '../../../db/schema';
import { resetDb, withTestApp } from '../../../db/test-setup';
import { runHoldsAndOffers } from '../waitlist/job';
import { cancelBooking } from './cancel';
import { adjustBooking } from '../../payment/adjust-service';
import { request, callerAt } from '../../person/test-fixtures';
import { usherCookie } from '../../payment/test-fixtures';
import { confirmBooking } from './confirm';
import { guestMessage } from './messages';
import { createBooking } from './service';
import { bookingFixture, held, storedNotifications } from './test-fixtures';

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
	const booking = await createBooking(null, f.event.id, f.guest(), callerAt('one'));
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
	const initial = await createBooking(null, f.event.id, f.guest(), callerAt('one'));
	const waiting = await createBooking(null, f.event.id, f.guest(), callerAt('two'));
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
	const result = await createBooking(actor, f.event.id, input, callerAt('one'));
	const [mail] = await mails();
	expect(mail).toMatchObject({
		toEmail: 'member@example.test',
		subject: 'Pendaftaran acara terkonfirmasi: Retreat'
	});
	expect(mail.body).toContain(result.ticketCode);
	expect(mail.body).toContain('General');
	expect(mail.body).not.toContain('#t=');
});

test('an expiring hold and confirmation cannot both win', async () => {
	const f = await bookingFixture({ capacity: 1 });
	let confirmed = 0;
	for (let round = 0; round < 20; round++) {
		const create = await createBooking(null, f.event.id, f.guest(), callerAt('race' + round));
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
	expect(
		(await mails()).filter(({ subject }) => subject.startsWith('Pendaftaran acara terkonfirmasi'))
	).toHaveLength(confirmed);
}, 20000);

test('guest links expire after two rotations', async () => {
	const f = await bookingFixture({ capacity: 1 });
	const initial = await createBooking(null, f.event.id, f.guest(), callerAt('one'));
	const waiting = await createBooking(null, f.event.id, f.guest(), callerAt('two'));
	const [hold, line] = await mails();
	await send(initial.bookingId, '/cancel', token(hold.body), 'POST');
	const offer = token((await mails()).at(-1)!.body);
	expect((await send(waiting.bookingId, '/confirm', offer, 'POST')).status).toBe(200);
	expect((await send(waiting.bookingId, '', offer)).status).toBe(200);
	expect((await send(waiting.bookingId, '', token(line.body))).status).toBe(404);
});

test('paid guest receives a usable token in the booking response', async () => {
	const f = await bookingFixture({ price: 10, account: true });
	const booking = await createBooking(null, f.event.id, f.guest(), callerAt('one'));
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
	expect(
		await createBooking(member.actor, f.event.id, member.input, callerAt('two'))
	).not.toHaveProperty('accessToken');
});

test('booking emails show the adjusted total in the event currency', () => {
	const { mail } = guestMessage(
		{ id: 'one', total: 2000, adjustment: -950, ticketCode: 'ABCDEFGH', holdUntil: null },
		'confirmed',
		{
			event: 'Retreat',
			session: 'Morning',
			currency: 'SGD',
			timezone: 'Asia/Jakarta',
			paid: 0,
			tickets: []
		},
		{ email: 'guest@example.test', locale: 'en' }
	);
	expect(mail.body).toContain('Total: SGD\u00a010.50');
	expect(mail.body).toContain('Paid: SGD\u00a00.00');
});

test('a waitlisted guest adjusted to zero confirms by the offer link', async () => {
	const f = await bookingFixture({ capacity: 1, price: 20, account: true });
	const holder = await f.member();
	const held = await createBooking(holder.actor, f.event.id, holder.input, callerAt('one'));
	const waiting = await createBooking(null, f.event.id, f.guest(), callerAt('two'));
	await adjustBooking(f.admin.actor, waiting.bookingId, { amount: -20, reason: 'Free place' });
	await cancelBooking(holder.actor, held.bookingId, {});
	const offer = token((await mails()).at(-1)!.body);
	expect(await (await send(waiting.bookingId, '/confirm', offer, 'POST')).json()).toMatchObject({
		status: 'confirmed'
	});
});

const guestSubjects = {
	en: [
		'Complete your booking',
		'You are on the waitlist',
		'A place is free: Retreat',
		'Booking confirmed: Retreat'
	],
	id: [
		'Selesaikan pendaftaran acara Anda',
		'Anda masuk daftar tunggu',
		'Tempat tersedia: Retreat',
		'Pendaftaran acara terkonfirmasi: Retreat'
	]
};

for (const locale of ['en', 'id'] as const)
	test(`a guest who booked in ${locale} gets every email in it and no notification`, async () => {
		const f = await bookingFixture({ capacity: 1 });
		await db.$client`update events set names_required = false where id = ${f.event.id}`;
		const { people, ...rest } = f.guest();
		const input = { ...rest, people: [{ ...people[0], name: undefined }] };
		const book = async () => {
			const path = `events/${f.event.id}/bookings`;
			const response = await request('POST', path, '', input, locale);
			expect(response.status).toBe(200);
			return (await response.json()).bookingId as string;
		};
		const first = await book();
		const second = await book();
		await send(first, '/cancel', token((await mails())[0].body), 'POST');
		const offer = (await mails()).at(-1)!;
		await send(second, '/confirm', token(offer.body), 'POST');
		const all = await mails();
		expect(all.map(({ subject }) => subject)).toEqual(guestSubjects[locale]);
		const [guest, paid, code] =
			locale === 'en'
				? ['Guest 1', 'Paid', 'Ticket code']
				: ['Tamu 1', 'Sudah dibayar', 'Kode tiket'];
		for (const { body } of all) {
			expect(body).toContain('\n' + guest + ': General');
			expect(body).toContain('\n' + paid + ': ');
			expect(body).toContain('\n' + code + ': ');
		}
		expect(all.map(({ body }) => /Complete it before|Selesaikan sebelum/.test(body))).toEqual([
			false,
			false,
			true,
			false
		]);
		expect(await storedNotifications()).toEqual([]);
	});

test('a guest booked at the counter gets the email in the language of the usher', async () => {
	const f = await bookingFixture();
	const cookie = await usherCookie(f.admin.branchId);
	const response = await request(
		'POST',
		`events/${f.event.id}/counter-bookings`,
		cookie,
		f.guest(),
		'en'
	);
	expect(response.status).toBe(200);
	expect(await mails()).toMatchObject([{ subject: 'Booking confirmed: Retreat' }]);
	expect(await storedNotifications()).toEqual([]);
});

test('a free member booking is told once, in the account language, also without an email', async () => {
	const f = await bookingFixture();
	const withEmail = await f.member();
	const { personId } = withEmail.actor;
	await db.update(people).set({ email: 'member@mail.id' }).where(eq(people.id, personId));
	await db.insert(accounts).values({ personId, locale: 'en' });
	const noEmail = await f.member();
	const told = [];
	for (const { actor, input } of [withEmail, noEmail]) {
		const { bookingId } = await createBooking(actor, f.event.id, input, callerAt('one'));
		told.push({
			personId: actor.personId,
			kind: 'booking_confirmed' as const,
			data: { bookingId, event: 'Retreat' }
		});
	}
	expect(await storedNotifications()).toEqual(told);
	expect(await mails()).toMatchObject([
		{ toEmail: 'member@mail.id', subject: 'Booking confirmed: Retreat' }
	]);
});

test('a member booked at the counter is told in the account language', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member();
	await db.update(people).set({ email: 'm@mail.id' }).where(eq(people.id, actor.personId));
	const path = `events/${f.event.id}/counter-bookings`;
	const response = await request('POST', path, await usherCookie(f.admin.branchId), input, 'en');
	expect(response.status).toBe(200);
	expect(await storedNotifications()).toMatchObject([
		{ personId: actor.personId, kind: 'booking_confirmed' }
	]);
	expect(await mails()).toMatchObject([{ subject: 'Pendaftaran acara terkonfirmasi: Retreat' }]);
});

test('a title of several lines still gives a subject of one line', async () => {
	const f = await bookingFixture();
	await db.$client`update events set title = ${'Retreat\n' + 'x'.repeat(190)} where id = ${f.event.id}`;
	const { actor, input } = await f.member();
	await db.update(people).set({ email: 'm@mail.id' }).where(eq(people.id, actor.personId));
	await createBooking(actor, f.event.id, input, callerAt('one'));
	await createBooking(null, f.event.id, f.guest(), callerAt('two'));
	const [mail] = await mails();
	expect(mail.subject).toBe('Pendaftaran acara terkonfirmasi: Retreat ' + 'x'.repeat(190));
});

test('a guest cannot confirm or cancel with a wrong token or the token of another booking', async () => {
	const f = await bookingFixture();
	const booking = await createBooking(null, f.event.id, f.guest(), callerAt('one'));
	await createBooking(null, f.event.id, f.guest(), callerAt('two'));
	const [own, other] = (await mails()).map(({ body }) => token(body));
	for (const route of ['', '/confirm', '/cancel'])
		for (const secret of [undefined, 'wrong', other])
			expect([
				route,
				(await send(booking.bookingId, route, secret, route ? 'POST' : 'GET')).status
			]).toEqual([route, 404]);
	const view = await send(booking.bookingId, '', own);
	expect(await view.json()).toMatchObject({ status: 'pending' });
});

test('a guest cannot confirm an unpaid paid booking or cancel a confirmed one', async () => {
	const paid = await bookingFixture({ price: 10, account: true });
	const unpaid = await createBooking(null, paid.event.id, paid.guest(), callerAt('one'));
	expect((await send(unpaid.bookingId, '/confirm', unpaid.accessToken, 'POST')).status).toBe(403);
	const free = await bookingFixture({ admin: paid.admin });
	const { bookingId } = await createBooking(null, free.event.id, free.guest(), callerAt('two'));
	const secret = token((await mails()).at(-1)!.body);
	expect((await send(bookingId, '/confirm', secret, 'POST')).status).toBe(200);
	expect((await send(bookingId, '/cancel', secret, 'POST')).status).toBe(403);
	expect((await db.select().from(bookings)).map(({ status }) => status).sort()).toEqual([
		'confirmed',
		'pending'
	]);
});
