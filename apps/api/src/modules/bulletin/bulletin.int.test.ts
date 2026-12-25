import { afterEach, beforeEach, expect, setSystemTime, test } from 'bun:test';
import { db } from '../../db/client';
import { branches } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { request } from '../person/test-fixtures';
import { makeService, scheduleSetup } from '../schedule/test-fixtures';

beforeEach(resetDb);
afterEach(() => setSystemTime());

const publicGet = (path: string) => request('GET', 'public/' + path);

test('public schedule includes joint services only for participating branches and hides drafts', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	await db.insert(branches).values({
		code: 'BDG',
		name: 'Bandung',
		addressLine: 'Main Street',
		city: 'Bandung',
		timezone: 'Asia/Jakarta'
	});
	const draft = await makeService(host, hostBranchId, { date: '2027-02-07' });
	const published = await makeService(host, hostBranchId, {
		date: '2027-02-08',
		visitingSpeakerName: 'Visiting Guest',
		jointBranchIds: [guestBranchId]
	});
	await db.$client`update services set status = 'published' where id = ${published.id}`;
	setSystemTime(new Date('2027-02-06T18:00:00Z'));
	const response = await publicGet('branches/EAST/bulletin');
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		week: { from: '2027-02-07', to: '2027-02-13' },
		services: [
			{
				id: published.id,
				joint: true,
				speaker: { name: 'Visiting Guest', photoUrl: null, visiting: true }
			}
		]
	});
	expect((await (await publicGet('branches/BDG/bulletin')).json()).services).toEqual([]);
	expect((await (await publicGet('branches/JKT/home')).json()).nextService.id).toBe(published.id);
	expect(
		(await (await publicGet('branches/JKT/bulletin')).json()).services.map(
			(item: { id: string }) => item.id
		)
	).toEqual([published.id]);
	expect(
		(await (await publicGet('branches/JKT/services?when=upcoming')).json()).items.map(
			(item: { id: string }) => item.id
		)
	).toEqual([published.id]);
	expect((await publicGet('services/' + draft.id)).status).toBe(404);
	const service = await (await publicGet('services/' + published.id)).json();
	expect(service.speaker).toEqual({ name: 'Visiting Guest', photoUrl: null, visiting: true });
	expect(JSON.stringify(service)).not.toMatch(/personId|speakerPersonId/);
});

test('shared announcements use the viewing branch date and older summaries remain in Worship', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	await db.$client`update branches set timezone = 'America/New_York' where id = ${guestBranchId}`;
	const older = await makeService(host, hostBranchId, {
		date: '2027-01-22',
		visitingSpeakerName: 'Guest',
		jointBranchIds: [guestBranchId]
	});
	await db.$client`update services set status = 'published', summary = 'Summary' where id = ${older.id}`;
	const announce = async (fields: object) => {
		const response = await host('POST', 'branches/' + hostBranchId + '/announcements', {
			title: 'Notice',
			body: 'News',
			showFrom: '2027-02-06',
			showUntil: '2027-02-06',
			alsoBranchIds: [guestBranchId],
			...fields
		});
		expect(response.status).toBe(200);
		return (await response.json()).id;
	};
	await announce({});
	await announce({ title: 'Later', showFrom: '2027-02-08', showUntil: '2027-02-09' });
	const removed = await announce({ title: 'Removed' });
	expect((await host('DELETE', 'announcements/' + removed)).status).toBe(200);
	setSystemTime(new Date('2027-02-06T20:00:00Z'));
	expect((await (await publicGet('branches/JKT/bulletin')).json()).announcements).toEqual([]);
	expect(await (await publicGet('branches/EAST/bulletin')).json()).toMatchObject({
		announcements: [{ title: 'Notice' }],
		summaries: []
	});
	expect(await (await publicGet('branches/EAST/services?when=past')).json()).toMatchObject({
		items: [{ id: older.id }]
	});
	expect(await (await publicGet('branches/EAST/home')).json()).toMatchObject({
		nextService: null,
		latestSummary: { id: older.id },
		announcements: [{ title: 'Notice' }]
	});
	expect(await (await publicGet('branches')).json()).toEqual({
		items: [
			{ code: 'JKT', name: 'Central' },
			{ code: 'EAST', name: 'East' }
		],
		nextCursor: null
	});
	expect((await publicGet('branches/NONE/home')).status).toBe(404);
});

test('public church search pages matches by name and code', async () => {
	await scheduleSetup();
	const first = await (await publicGet('branches?search=e&limit=1')).json();
	expect(first.items).toEqual([{ code: 'JKT', name: 'Central' }]);
	expect(first.nextCursor).not.toBeNull();
	const next = await (
		await publicGet('branches?search=e&limit=1&cursor=' + encodeURIComponent(first.nextCursor))
	).json();
	expect(next).toEqual({ items: [{ code: 'EAST', name: 'East' }], nextCursor: null });
	expect(await (await publicGet('branches?search=JKT')).json()).toEqual({
		items: [{ code: 'JKT', name: 'Central' }],
		nextCursor: null
	});
});

test('Worship paginates services with matching start times', async () => {
	const { host, hostBranchId } = await scheduleSetup();
	const fields = { visitingSpeakerName: 'Visiting Guest' };
	const first = await makeService(host, hostBranchId, fields);
	const second = await makeService(host, hostBranchId, fields);
	await db.$client`update services set status = 'published' where id in (${first.id}, ${second.id})`;
	setSystemTime(new Date('2027-02-06T18:00:00Z'));
	const path = 'branches/JKT/services?when=upcoming&limit=1';
	const page = await (await publicGet(path)).json();
	expect(page.items).toMatchObject([{ id: first.id }]);
	const next = await (
		await publicGet(path + '&cursor=' + encodeURIComponent(page.nextCursor))
	).json();
	expect(next.items).toMatchObject([{ id: second.id }]);
	expect(next.nextCursor).toBeNull();
});
