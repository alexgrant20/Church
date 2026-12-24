import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { cancelBooking } from '../../event/booking/cancel';
import { createBooking } from '../../event/booking/service';
import { bookingFixture } from '../../event/booking/test-fixtures';
import { actions } from '../../payment/midtrans/notify-fixtures';
import { usherCookie } from '../../payment/test-fixtures';
import { otherBranch, request, callerAt } from '../../person/test-fixtures';
import { setSetting } from '../../settings/service';

beforeEach(resetDb);
const checkIns = 'door/event-check-ins';

async function openSession(id: string) {
	await db.$client`update event_sessions set starts_at = now() + interval '30 minutes', ends_at = now() + interval '1 hour' where id = ${id}`;
}

async function ticketFixture(price = 0) {
	const f = await bookingFixture({ price, account: price > 0 });
	await openSession(f.session.id);
	const { actor, input } = await f.member();
	const booking = await createBooking(actor, f.event.id, input, callerAt('door'));
	const [person] =
		await db.$client`select id from booking_people where booking_id = ${booking.bookingId}`;
	return {
		...f,
		booking,
		actor,
		cookie: await usherCookie(f.admin.branchId),
		path: 'door/tickets/' + booking.ticketCode + '?sessionId=' + f.session.id,
		body: { sessionId: f.session.id, bookingPersonIds: [String(person.id)] }
	};
}

test('door lists open sessions, finds confirmed ticket holders, and checks in and undoes', async () => {
	const f = await ticketFixture();
	await bookingFixture({ admin: f.admin });
	const sessionPath = 'door/event-sessions/' + f.session.id;
	expect((await request('GET', sessionPath, f.cookie)).status).toBe(200);
	const sessionList = await request('GET', 'door/event-sessions', f.cookie);
	expect(sessionList.status).toBe(200);
	expect((await sessionList.json()).items).toEqual([
		expect.objectContaining({
			id: f.session.id,
			eventTitle: f.event.title,
			sessionName: f.session.name
		})
	]);
	const scan = await request('GET', f.path, f.cookie);
	expect(scan.status).toBe(200);
	const ticket = await scan.json();
	expect(ticket).toEqual({
		bookingId: f.booking.bookingId,
		eventTitle: f.event.title,
		sessionName: f.session.name,
		status: 'confirmed',
		people: [
			{
				bookingPersonId: f.body.bookingPersonIds[0],
				name: 'Alex Stone',
				ticketTypeName: 'General',
				checkedIn: false
			}
		]
	});
	const search = await request(
		'GET',
		'door/event-sessions/' + f.session.id + '/people?q=stone',
		f.cookie
	);
	expect(search.status).toBe(200);
	expect((await search.json()).items).toEqual(ticket.people);
	expect((await request('POST', checkIns, f.cookie, f.body)).status).toBe(200);
	const [first] =
		await db.$client`select checked_in_at, checked_in_by_person_id from booking_people where id = ${f.body.bookingPersonIds[0]}`;
	expect(first.checked_in_at).toBeTruthy();
	expect(first.checked_in_by_person_id).toBeTruthy();
	expect((await request('POST', checkIns, f.cookie, f.body)).status).toBe(200);
	expect(await actions('booking.checked_in')).toHaveLength(1);
	const [again] =
		await db.$client`select checked_in_at, checked_in_by_person_id from booking_people where id = ${f.body.bookingPersonIds[0]}`;
	expect(again).toEqual(first);
	expect((await request('DELETE', checkIns, f.cookie, f.body)).status).toBe(200);
	const [undone] =
		await db.$client`select checked_in_at, checked_in_by_person_id from booking_people where id = ${f.body.bookingPersonIds[0]}`;
	expect(undone).toEqual({ checked_in_at: null, checked_in_by_person_id: null });
	expect(await actions('booking.check_in_removed')).toHaveLength(1);
});

test.each(['pending', 'cancelled'] as const)(
	'a %s ticket is visible but cannot check in',
	async (status) => {
		const f = await ticketFixture(10000);
		if (status === 'cancelled') await cancelBooking(f.actor, f.booking.bookingId, {});
		const scan = await request('GET', f.path, f.cookie);
		expect(scan.status).toBe(200);
		expect(await scan.json()).toMatchObject({ status });
		const search = await request(
			'GET',
			'door/event-sessions/' + f.session.id + '/people?q=sto',
			f.cookie
		);
		expect((await search.json()).items).toEqual([]);
		const result = await request('POST', checkIns, f.cookie, f.body);
		expect(result.status).toBe(409);
		expect(await result.json()).toEqual({ code: 'error_not_confirmed' });
		expect(await actions('booking.checked_in')).toHaveLength(0);
	}
);

test('another event ticket in scope returns its event and session, but out-of-scope tickets are hidden', async () => {
	const f = await ticketFixture();
	const other = await bookingFixture({ admin: f.admin });
	await openSession(other.session.id);
	await db.$client`update events set title = 'Workshop' where id = ${other.event.id}`;
	const scan = await request(
		'GET',
		'door/tickets/' + f.booking.ticketCode + '?sessionId=' + other.session.id,
		f.cookie
	);
	expect(scan.status).toBe(409);
	expect(await scan.json()).toEqual({
		code: 'error_wrong_event',
		eventTitle: f.event.title,
		sessionName: f.session.name
	});
	const wrongSession = { ...f.body, sessionId: other.session.id };
	expect((await request('POST', checkIns, f.cookie, wrongSession)).status).toBe(404);
	expect(await actions('booking.checked_in')).toHaveLength(0);
	expect(
		(await request('POST', checkIns, f.cookie, { bookingPersonIds: f.body.bookingPersonIds }))
			.status
	).toBe(400);
	const outside = await usherCookie(await otherBranch());
	expect((await request('GET', 'door/event-sessions/' + f.session.id, outside)).status).toBe(404);
	expect((await request('GET', f.path, outside)).status).toBe(404);
	expect((await request('POST', checkIns, outside, f.body)).status).toBe(404);
	expect(
		(await request('GET', f.path.replace(f.booking.ticketCode, 'ZZZZZZZZ'), f.cookie)).status
	).toBe(404);
});

test('event door pages start at the branch opening window and advance by keyset', async () => {
	const f = await ticketFixture();
	const second = await bookingFixture({ admin: f.admin });
	await openSession(second.session.id);
	await setSetting(f.admin.actor, 'checkIn.opensMinutes', f.admin.branchId, 10);
	const list = (query: string) => request('GET', 'door/event-sessions?' + query, f.cookie);
	expect(await (await list('limit=1')).json()).toEqual({ items: [], nextCursor: null });
	await setSetting(f.admin.actor, 'checkIn.opensMinutes', f.admin.branchId, 60);
	const first = await (await list('limit=1')).json();
	expect(first.items).toHaveLength(1);
	expect(first.nextCursor).toBeString();
	const next = await (await list('limit=1&cursor=' + encodeURIComponent(first.nextCursor))).json();
	expect(next.items).toHaveLength(1);
	expect(next.nextCursor).toBeNull();
	expect(new Set([first.items[0].id, next.items[0].id])).toEqual(
		new Set([f.session.id, second.session.id])
	);
});
