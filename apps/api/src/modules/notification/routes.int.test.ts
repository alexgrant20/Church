import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { notifications } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { memberCookie } from '../event/booking/test-fixtures';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import type { Notification } from './kinds';
import { pathFor } from './service';

beforeEach(resetDb);

async function twoPeople() {
	const { branchId } = await signIn();
	const { people } = await seedHousehold(branchId, [{}, {}]);
	const [a, b] = await Promise.all(
		people.map(async ({ id }) => ({ id, cookie: await memberCookie(id) }))
	);
	return { a, b };
}

async function add(personId: string, name: string) {
	const [row] = await db
		.insert(notifications)
		.values({ personId, kind: 'addition_approved', data: { name } })
		.returning({ id: notifications.id });
	return row.id;
}

const list = async (cookie: string, query = '', language = 'id') =>
	(await request('GET', 'me/notifications' + query, cookie, undefined, language)).json();
const unread = async (cookie: string) =>
	(await (await request('GET', 'me/notifications/unread', cookie)).json()).count;
const upTo = (cookie: string, id: string) =>
	request('POST', 'me/notifications/read', cookie, { upTo: id });

test('the same line is written in the language of each request', async () => {
	const { a } = await twoPeople();
	const id = await add(a.id, 'Maria');
	const expected = { id, detail: null, path: '/me', read: false, createdAt: expect.any(String) };
	expect(await list(a.cookie)).toEqual({
		items: [{ ...expected, title: 'Penambahan anggota keluarga disetujui: Maria' }],
		nextCursor: null
	});
	expect((await list(a.cookie, '', 'en')).items).toEqual([
		{ ...expected, title: 'Adding a family member was approved: Maria' }
	]);
	const response = await request('GET', 'me/notifications', a.cookie);
	expect(response.headers.get('cache-control')).toContain('no-store');
});

test('pages run from newest to oldest without a gap or a repeat', async () => {
	const { a } = await twoPeople();
	const ids: string[] = [];
	for (const name of ['1', '2', '3']) ids.unshift(await add(a.id, name));
	const first = await list(a.cookie, '?limit=2');
	const second = await list(a.cookie, '?limit=2&cursor=' + first.nextCursor);
	expect(second.nextCursor).toBeNull();
	expect([...first.items, ...second.items].map(({ id }) => id)).toEqual(ids);
	expect((await request('GET', 'me/notifications?limit=101', a.cookie)).status).toBe(400);
});

test('reading one, and all that were on screen, lowers the unread number', async () => {
	const { a } = await twoPeople();
	const [first, second, late] = [await add(a.id, '1'), await add(a.id, '2'), await add(a.id, '3')];
	expect(await unread(a.cookie)).toBe(3);
	for (let i = 0; i < 2; i++) {
		const response = await request('POST', `me/notifications/${first}/read`, a.cookie);
		expect([response.status, await response.json()]).toEqual([200, {}]);
	}
	expect(await unread(a.cookie)).toBe(2);
	const before = await db.select().from(notifications).where(eq(notifications.id, first));
	expect((await upTo(a.cookie, second)).status).toBe(200);
	expect(await db.select().from(notifications).where(eq(notifications.id, first))).toEqual(before);
	expect(await unread(a.cookie)).toBe(1);
	const { items } = await list(a.cookie);
	expect(items.map(({ id, read }: { id: string; read: boolean }) => [id, read])).toEqual([
		[late, false],
		[second, true],
		[first, true]
	]);
});

test('nobody reaches the notifications of someone else, not even in one household', async () => {
	const { a, b } = await twoPeople();
	const id = await add(a.id, 'Maria');
	expect((await list(b.cookie)).items).toEqual([]);
	expect(await unread(b.cookie)).toBe(0);
	expect((await request('POST', `me/notifications/${id}/read`, b.cookie)).status).toBe(404);
	expect((await upTo(b.cookie, id)).status).toBe(200);
	expect(await unread(a.cookie)).toBe(1);
	const unknown = '01a2a595-5d8d-7ce8-89c7-d554656a1976';
	expect((await request('POST', `me/notifications/${unknown}/read`, a.cookie)).status).toBe(404);
	expect((await request('POST', 'me/notifications/x/read', a.cookie)).status).toBe(400);
	expect((await upTo(a.cookie, 'x')).status).toBe(400);
});

test('signed out, every call is refused', async () => {
	const id = '01a2a595-5d8d-7ce8-89c7-d554656a1976';
	for (const [method, path, body] of [
		['GET', ''],
		['GET', '/unread'],
		['POST', '/read', { upTo: id }],
		['POST', `/${id}/read`]
	] as const)
		expect((await request(method, 'me/notifications' + path, '', body)).status).toBe(401);
});

test('a line opens only a page its reader may open', () => {
	const place = { startsAt: '', service: '', branch: '', timezone: '' };
	const time = { startsAt: '', endsAt: '' };
	const booking = { bookingId: 'b', event: '' };
	const scheduled = (count: number): Notification => ({
		kind: 'preaching_scheduled',
		data: { serviceId: 's', count, ...place }
	});
	const changed: Notification = {
		kind: 'preaching_changed',
		data: { serviceId: 's', before: time, after: time, branch: '', timezone: '' }
	};
	const as = (role: 'superadmin' | 'branch_admin' | 'pastor' | 'usher') => [
		{ role, branchId: null }
	];
	expect(pathFor({ kind: 'booking_confirmed', data: booking }, [])).toBe('/bookings/b');
	expect(
		pathFor({ kind: 'booking_offer', data: { ...booking, holdUntil: '', timezone: '' } }, [])
	).toBe('/bookings/b');
	expect(pathFor({ kind: 'addition_approved', data: { name: '' } }, [])).toBe('/me');
	expect(pathFor({ kind: 'addition_declined', data: { name: '', reason: '' } }, [])).toBe('/me');
	expect(pathFor({ kind: 'preaching_removed', data: place }, as('pastor'))).toBeNull();
	for (const role of ['superadmin', 'branch_admin', 'pastor'] as const)
		for (const one of [scheduled(1), changed])
			expect(pathFor(one, as(role))).toBe('/my-services/s');
	expect(pathFor(scheduled(2), as('pastor'))).toBe('/my-services');
	expect(pathFor(scheduled(2), as('branch_admin'))).toBeNull();
	for (const roles of [[], as('usher')])
		for (const one of [scheduled(1), scheduled(2), changed]) expect(pathFor(one, roles)).toBeNull();
});
