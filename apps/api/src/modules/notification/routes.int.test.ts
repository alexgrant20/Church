import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { notifications, roleAssignments, services } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { memberCookie } from '../event/booking/test-fixtures';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import { makeService, scheduleSetup, scheduleStaff } from '../schedule/test-fixtures';
import type { Notification } from './kinds';
import { pathFor } from './list-service';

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
const readSeen = (cookie: string, seen: string[]) =>
	request('POST', 'me/notifications/read', cookie, { seen });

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

test('the bell asks for the unread number and the newest line, read or not', async () => {
	const { a, b } = await twoPeople();
	await add(a.id, '1');
	const newest = await add(a.id, '2');
	await request('POST', `me/notifications/${newest}/read`, a.cookie);
	const ask = async (cookie: string) =>
		(await request('GET', 'me/notifications/unread', cookie)).json();
	expect(await ask(a.cookie)).toEqual({ count: 1, newest });
	expect(await ask(b.cookie)).toEqual({ count: 0, newest: null });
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
	expect((await readSeen(a.cookie, [second])).status).toBe(200);
	expect(await db.select().from(notifications).where(eq(notifications.id, first))).toEqual(before);
	expect(await unread(a.cookie)).toBe(1);
	const { items } = await list(a.cookie);
	expect(items.map(({ id, read }: { id: string; read: boolean }) => [id, read])).toEqual([
		[late, false],
		[second, true],
		[first, true]
	]);
});

test('a line that was saved late, between two on screen, stays unread', async () => {
	const { a } = await twoPeople();
	const [older, first, between, last] = [
		await add(a.id, '1'),
		await add(a.id, '2'),
		await add(a.id, '3'),
		await add(a.id, '4')
	];
	await readSeen(a.cookie, [last, first]);
	const { items } = await list(a.cookie);
	expect(items.map(({ id, read }: { id: string; read: boolean }) => [id, read])).toEqual([
		[last, true],
		[between, false],
		[first, true],
		[older, true]
	]);
	expect((await readSeen(a.cookie, [])).status).toBe(400);
});

test('nobody reaches the notifications of someone else, not even in one household', async () => {
	const { a, b } = await twoPeople();
	const id = await add(a.id, 'Maria');
	expect((await list(b.cookie)).items).toEqual([]);
	expect(await unread(b.cookie)).toBe(0);
	expect((await request('POST', `me/notifications/${id}/read`, b.cookie)).status).toBe(404);
	expect((await readSeen(b.cookie, [id])).status).toBe(200);
	expect(await unread(a.cookie)).toBe(1);
	const unknown = '01a2a595-5d8d-7ce8-89c7-d554656a1976';
	expect((await request('POST', `me/notifications/${unknown}/read`, a.cookie)).status).toBe(404);
	expect((await request('POST', 'me/notifications/x/read', a.cookie)).status).toBe(400);
	expect((await readSeen(a.cookie, ['x'])).status).toBe(400);
});

test('signed out, every call is refused', async () => {
	const id = '01a2a595-5d8d-7ce8-89c7-d554656a1976';
	for (const [method, path, body] of [
		['GET', ''],
		['GET', '/unread'],
		['POST', '/read', { seen: [id] }],
		['POST', `/${id}/read`]
	] as const)
		expect((await request(method, 'me/notifications' + path, '', body)).status).toBe(401);
});

test('a line opens only a page its reader may open', () => {
	const place = { startsAt: '', service: '', branch: '', timezone: '' };
	const booking = { bookingId: 'b', event: '' };
	const scheduled: Notification = {
		kind: 'preaching_scheduled',
		data: { serviceId: 's', count: 2, ...place }
	};
	const path = (notification: Notification, role?: 'branch_admin' | 'pastor' | 'usher') =>
		pathFor(notification, role ? [{ role, branchId: 'x' }] : [], new Set());
	expect(path({ kind: 'booking_confirmed', data: booking })).toBe('/bookings/b');
	expect(path({ kind: 'booking_offer', data: { ...booking, holdUntil: '', timezone: '' } })).toBe(
		'/bookings/b'
	);
	expect(path({ kind: 'addition_approved', data: { name: '' } })).toBe('/me');
	expect(path({ kind: 'addition_declined', data: { name: '', reason: '' } })).toBe('/me');
	expect(path({ kind: 'preaching_removed', data: place }, 'pastor')).toBeNull();
	expect(path(scheduled, 'pastor')).toBe('/my-services');
	for (const role of ['branch_admin', 'usher', undefined] as const)
		expect(path(scheduled, role)).toBeNull();
});

test('a preaching line opens its service exactly while that page opens for its reader', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const speaker = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const other = await scheduleStaff(guestBranchId, 'Riley Pastor', 'pastor');
	const admin = await scheduleStaff(hostBranchId, 'Host Admin', 'branch_admin');
	const superadmin = await scheduleStaff(guestBranchId, 'Super Staff', 'branch_admin');
	await db
		.update(roleAssignments)
		.set({ role: 'superadmin', branchId: null })
		.where(eq(roleAssignments.personId, superadmin.person.id));
	const service = await makeService(host, hostBranchId, { speakerPersonId: speaker.person.id });
	const place = { startsAt: service.startsAt, service: 'S', branch: 'B', timezone: 'Asia/Jakarta' };
	const time = { startsAt: service.startsAt, endsAt: service.startsAt };
	const everyone = [speaker, other, admin, superadmin];
	for (const { person } of everyone)
		await db.insert(notifications).values([
			{
				personId: person.id,
				kind: 'preaching_scheduled',
				data: { serviceId: service.id, count: 1, ...place }
			},
			{
				personId: person.id,
				kind: 'preaching_changed',
				data: {
					serviceId: service.id,
					before: time,
					after: time,
					branch: 'B',
					timezone: 'Asia/Jakarta'
				}
			}
		]);
	async function opens() {
		const result: boolean[] = [];
		for (const { send } of everyone) {
			const { items } = await (await send('GET', 'me/notifications')).json();
			const page = await send('GET', `services/${service.id}/sermon`);
			const path = page.status === 200 ? '/my-services/' + service.id : null;
			expect(items.map((item: { path: string | null }) => item.path)).toEqual([path, path]);
			result.push(page.status === 200);
		}
		return result;
	}
	expect(await opens()).toEqual([true, false, true, true]);
	await db.update(services).set({ speakerPersonId: other.person.id });
	expect(await opens()).toEqual([false, true, true, true]);
	await db.update(services).set({ deletedAt: new Date() });
	expect(await opens()).toEqual([false, false, false, false]);
});
