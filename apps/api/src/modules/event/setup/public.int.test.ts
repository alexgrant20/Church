import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { otherBranch, request, signIn } from '../../person/test-fixtures';
import { setPaymentAccount } from '../../settings/payment-account-service';
import { setSetting } from '../../settings/service';
import { makeEvent } from './test-fixtures';

beforeEach(resetDb);

const day = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * day).toISOString();

async function event(cookie: string, branchId: string, options = {}) {
	return makeEvent(cookie, branchId, {
		bookingOpensAt: at(-10),
		bookingClosesAt: at(1),
		...options
	});
}

async function prepare(
	cookie: string,
	id: string,
	start: number,
	ticket: { price: number; earlyPrice?: number; earlyUntil?: string } = { price: 120 }
) {
	const path = 'events/' + id;
	expect(
		(
			await request('POST', path + '/sessions', cookie, {
				name: 'Session',
				startsAt: at(start),
				endsAt: at(start + 1),
				capacity: 5
			})
		).status
	).toBe(200);
	expect(
		(await request('POST', path + '/ticket-types', cookie, { name: 'General', ...ticket })).status
	).toBe(200);
	expect((await request('POST', path + '/publish', cookie)).status).toBe(200);
}

async function get(path: string) {
	const response = await request('GET', 'public/' + path);
	expect(response.status, await response.clone().text()).toBe(200);
	return response.json();
}

test('guest lists show published upcoming events only on the owning and shown-on branches', async () => {
	const { branchId, cookie } = await signIn();
	const east = await otherBranch();
	await db.$client`insert into branches (code, name, address_line, city, timezone) values ('WEST', 'West', 'High Street', 'Surabaya', 'Asia/Jakarta')`;
	const shared = await event(cookie, branchId, { audience: 'members', alsoBranchIds: [east] });
	const local = await event(cookie, branchId);
	const removed = await event(cookie, branchId, { alsoBranchIds: [east] });
	const past = await event(cookie, branchId, { bookingClosesAt: at(-3), alsoBranchIds: [east] });
	const draft = await event(cookie, branchId, { alsoBranchIds: [east] });
	await prepare(cookie, shared, 3);
	await prepare(cookie, local, 4);
	await prepare(cookie, removed, 2);
	await prepare(cookie, past, -3);
	await prepare(cookie, draft, 5);
	expect((await request('POST', 'events/' + draft + '/unpublish', cookie)).status).toBe(200);
	expect((await request('DELETE', 'events/' + removed, cookie)).status).toBe(200);
	expect((await get('branches/EAST/events')).items).toMatchObject([
		{ id: shared, audience: 'members' }
	]);
	expect((await get('branches/WEST/events')).items).toEqual([]);
	expect((await get('branches/JKT/events')).items).toMatchObject([{ id: shared }, { id: local }]);
	for (const id of [draft, removed]) {
		expect((await request('GET', 'public/events/' + id)).status).toBe(404);
	}
	const response = await request('GET', 'public/branches/EAST/events');
	expect(response.headers.get('cache-control')).toBe('public, max-age=30');
});

test('Home lists the three soonest events and the event list has a stable cursor', async () => {
	const { branchId, cookie } = await signIn();
	const ids = [];
	for (const start of [6, 3, 5, 4]) {
		const id = await event(cookie, branchId);
		await prepare(cookie, id, start);
		ids.push(id);
	}
	const expected = [ids[1], ids[3], ids[2], ids[0]];
	expect(
		(await get('branches/JKT/home')).upcomingEvents.map((item: { id: string }) => item.id)
	).toEqual(expected.slice(0, 3));
	const first = await get('branches/JKT/events?limit=2');
	expect(first.items.map((item: { id: string }) => item.id)).toEqual(expected.slice(0, 2));
	const second = await get(
		'branches/JKT/events?limit=2&cursor=' + encodeURIComponent(first.nextCursor)
	);
	expect(second.items.map((item: { id: string }) => item.id)).toEqual(expected.slice(2));
	expect(second.nextCursor).toBeNull();
});

test('current prices, availability and booking hours follow the read clock', async () => {
	const { branchId, cookie } = await signIn();
	const id = await event(cookie, branchId, { quota: 5 });
	const earlyUntil = at(0.5);
	await prepare(cookie, id, 3, { price: 120, earlyPrice: 70, earlyUntil });
	const { listPublicEvents, getPublicEvent } = await import('./public-service');
	const cutoff = new Date(earlyUntil);
	const before = new Date(cutoff.getTime() - 1);
	expect((await listPublicEvents(branchId, {}, before)).items).toMatchObject([
		{ id, priceFrom: 70, bookingOpen: true, full: false }
	]);
	expect((await getPublicEvent(id, before)).ticketTypes).toMatchObject([{ price: 70 }]);
	expect((await getPublicEvent(id, cutoff)).ticketTypes).toMatchObject([{ price: 120 }]);
	await db.$client`update events set held_count = 3 where id = ${id}`;
	expect(await getPublicEvent(id, before)).toMatchObject({ full: false, placesLeft: 2 });
	await db.$client`update event_sessions set held_count = 5 where event_id = ${id}`;
	expect(await getPublicEvent(id, new Date(at(2)))).toMatchObject({
		bookingOpen: false,
		priceFrom: 120,
		full: true,
		sessions: [{ placesLeft: 0 }]
	});
});

test('online payments require both IDR and an account, and instructions come from the event branch', async () => {
	const { actor, branchId, cookie } = await signIn();
	const idr = await event(cookie, branchId);
	await prepare(cookie, idr, 3);
	await setSetting(actor, 'payments.currency', branchId, 'SGD');
	await setSetting(actor, 'payments.counterInstructions', branchId, 'Visit the welcome desk.');
	const sgd = await event(cookie, branchId);
	await prepare(cookie, sgd, 4);
	expect(await get('events/' + idr)).toMatchObject({
		currency: 'IDR',
		onlinePayment: false,
		counterInstructions: 'Visit the welcome desk.'
	});
	await setPaymentAccount(
		{ ...actor, roles: [{ role: 'superadmin', branchId: null }] },
		{
			branchId: null,
			isProduction: false,
			clientKey: 'Client-Key',
			serverKey: 'Server-Key'
		}
	);
	expect(await get('events/' + idr)).toMatchObject({ onlinePayment: true });
	expect(await get('events/' + sgd)).toMatchObject({ currency: 'SGD', onlinePayment: false });
	const response = await request('GET', 'public/events/' + idr);
	expect(response.headers.get('cache-control')).toBe('public, max-age=30');
	const detail = await response.json();
	for (const field of [
		'branchId',
		'alsoBranchIds',
		'heldCount',
		'status',
		'createdAt',
		'updatedAt'
	]) {
		expect(detail).not.toHaveProperty(field);
	}
});

test('the public page shows only the live sessions and ticket types of its own event', async () => {
	const { branchId, cookie } = await signIn();
	const id = await event(cookie, branchId);
	await prepare(cookie, id, 3);
	await prepare(cookie, await event(cookie, branchId), 3);
	const extra = [
		['sessions', { name: 'Removed', startsAt: at(5), endsAt: at(6) }],
		['ticket-types', { name: 'Removed', price: 1 }],
		['add-ons', { name: 'Removed', price: 1 }],
		['questions', { label: 'Removed', kind: 'text' }]
	] as const;
	for (const [kind, fields] of extra) {
		const added = await request('POST', 'events/' + id + '/' + kind, cookie, fields);
		const part = 'event-parts/' + kind + '/' + (await added.json()).id;
		expect((await request('DELETE', part, cookie)).status).toBe(200);
	}
	expect(await get('events/' + id)).toMatchObject({
		sessions: [{ name: 'Session' }],
		ticketTypes: [{ name: 'General' }],
		addOns: [],
		questions: []
	});
	expect((await get('branches/JKT/events')).items).toMatchObject([
		{ priceFrom: 120 },
		{ priceFrom: 120 }
	]);
});
