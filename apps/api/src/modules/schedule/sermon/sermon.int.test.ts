import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { makeService, scheduleSetup, scheduleStaff } from '../test-fixtures';

beforeEach(resetDb);
const sql = db.$client;

test('a pastor writes their cross-branch sermon but cannot change the service time', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const pastor = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor', hostBranchId);
	const other = await scheduleStaff(guestBranchId, 'Riley Pastor', 'pastor');
	const service = await makeService(host, hostBranchId, { speakerPersonId: pastor.person.id });
	const path = 'services/' + service.id;
	const summary = '**Grace** and peace.';
	const body = {
		updatedAt: service.updatedAt,
		summary,
		sermonTitle: 'Grace',
		biblePassage: 'Ephesians 2'
	};

	expect((await other.send('GET', path + '/sermon')).status).toBe(404);
	const details = await pastor.send('GET', path + '/sermon');
	expect(details.status).toBe(200);
	expect(await details.json()).toMatchObject({
		id: service.id,
		branchName: 'Central',
		summary: null
	});
	expect((await other.send('PATCH', path + '/sermon', body)).status).toBe(404);
	expect(
		(await pastor.send('PATCH', path, { updatedAt: service.updatedAt, startTime: '09:00' })).status
	).toBe(404);
	const response = await pastor.send('PATCH', path + '/sermon', body);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		summary,
		sermonTitle: 'Grace',
		biblePassage: 'Ephesians 2',
		edited: false,
		summaryUpdatedAt: expect.any(String)
	});
	const [audit] =
		await sql`select diff from audit_logs where entity_id = ${service.id} and action = 'service.summary_updated'`;
	expect(audit.diff).toEqual({
		summary: { changed: true },
		sermonTitle: { before: null, after: 'Grace' },
		biblePassage: { before: null, after: 'Ephesians 2' }
	});
	expect((await pastor.send('PATCH', path + '/sermon', body)).status).toBe(409);
});

test('the host admin can summarize a visiting speaker’s service', async () => {
	const { host, hostBranchId, guest } = await scheduleSetup();
	const visiting = await makeService(host, hostBranchId, { visitingSpeakerName: 'Guest' });
	const path = 'services/' + visiting.id + '/sermon';
	const body = { updatedAt: visiting.updatedAt, summary: 'A summary.' };
	expect((await guest('PATCH', path, body)).status).toBe(404);
	expect((await host('PATCH', path, body)).status).toBe(200);
});

test('My services paginates past assignments newest first across branches', async () => {
	const { host, hostBranchId, guest, guestBranchId } = await scheduleSetup();
	const pastor = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const older = await makeService(host, hostBranchId, {
		date: '2000-01-01',
		speakerPersonId: pastor.person.id
	});
	const newer = await makeService(guest, guestBranchId, {
		date: '2000-01-02',
		speakerPersonId: pastor.person.id
	});
	await makeService(guest, guestBranchId, { date: '2000-01-03', visitingSpeakerName: 'Guest' });
	await makeService(host, hostBranchId, { date: '2999-01-01', speakerPersonId: pastor.person.id });
	await sql`update services set summary = 'A summary.' where id = ${newer.id}`;
	const path = 'me/services?when=past&limit=1';
	const response = await pastor.send('GET', path);
	expect(response.status).toBe(200);
	const page = await response.json();
	expect(page.items).toEqual([
		expect.objectContaining({
			id: newer.id,
			branchName: 'East',
			branchTimezone: 'Asia/Jakarta',
			hasSummary: true
		})
	]);
	expect(page.nextCursor).toBeString();
	const next = await pastor.send('GET', path + '&cursor=' + page.nextCursor);
	expect(await next.json()).toEqual({
		items: [expect.objectContaining({ id: older.id, branchName: 'Central', hasSummary: false })],
		nextCursor: null
	});
});
