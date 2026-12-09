import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { makeService, scheduleSetup, scheduleStaff } from '../test-fixtures';

beforeEach(resetDb);
const sql = db.$client;
const range = '?from=2027-02-01&to=2027-02-28';

test('saving unchanged service fields and joint branches leaves the row and audit alone', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const { person } = await scheduleStaff(guestBranchId, 'East Pastor', 'pastor');
	const fields = { name: 'Worship', jointBranchIds: [guestBranchId], speakerPersonId: person.id };
	const service = await makeService(host, hostBranchId, fields);
	const response = await host('PATCH', 'services/' + service.id, {
		...fields,
		updatedAt: service.updatedAt
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({ edited: false, updatedAt: service.updatedAt });
	expect(
		await sql`select id from audit_logs where entity_id = ${service.id} and action = 'service.updated'`
	).toHaveLength(0);
});

test('only the host branch edits or removes a joint service', async () => {
	const { host, hostBranchId, guest, guestBranchId } = await scheduleSetup();
	const service = await makeService(host, hostBranchId, { jointBranchIds: [guestBranchId] });
	const path = 'services/' + service.id;
	const gridPath = 'branches/' + guestBranchId + '/services' + range;
	const grid = await guest('GET', gridPath);
	expect(grid.status).toBe(200);
	expect((await grid.json()).items).toEqual([
		expect.objectContaining({ id: service.id, joint: true, editable: false })
	]);

	const patch = { updatedAt: service.updatedAt, startTime: '09:00', endTime: '11:00' };
	expect((await guest('PATCH', path, patch)).status).toBe(404);
	expect((await guest('DELETE', path)).status).toBe(404);
	const moved = await host('PATCH', path, patch);
	expect(moved.status).toBe(200);
	expect(await moved.json()).toMatchObject({ startsAt: '2027-02-07T02:00:00.000Z', edited: true });
	const [audit] =
		await sql`select diff from audit_logs where entity_id = ${service.id} and action = 'service.updated'`;
	expect(Object.keys(audit.diff).sort()).toEqual(['endsAt', 'startsAt']);
	expect((await host('PATCH', path, patch)).status).toBe(409);

	expect((await host('DELETE', path)).status).toBe(200);
	const [deleted] = await sql`select deleted_at from services where id = ${service.id}`;
	expect(deleted.deleted_at).not.toBeNull();
	expect(await (await guest('GET', gridPath)).json()).toEqual({ items: [] });
});

test('removing the speaker returns a published service to draft', async () => {
	const { host, hostBranchId } = await scheduleSetup();
	const service = await makeService(host, hostBranchId, { visitingSpeakerName: 'Guest' });
	await sql`update services set status = 'published' where id = ${service.id}`;
	const response = await host('PATCH', 'services/' + service.id, {
		updatedAt: service.updatedAt,
		visitingSpeakerName: null
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({ status: 'draft' });
});

test('the grid rejects a range of 99 days', async () => {
	const { host, hostBranchId } = await scheduleSetup();
	expect(
		(await host('GET', 'branches/' + hostBranchId + '/services?from=2027-01-01&to=2027-04-10'))
			.status
	).toBe(400);
});
