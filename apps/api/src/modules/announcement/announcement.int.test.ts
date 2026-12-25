import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../db/client';
import { resetDb } from '../../db/test-setup';
import { scheduleSetup } from '../schedule/test-fixtures';

beforeEach(resetDb);

test('shared announcements are editable only by their owner and audited', async () => {
	const { host, hostBranchId, guest, guestBranchId } = await scheduleSetup();
	const path = 'branches/' + hostBranchId + '/announcements';
	const input = {
		title: 'Notice',
		body: '**News**',
		showFrom: '2027-01-01',
		showUntil: '2027-01-02',
		alsoBranchIds: [guestBranchId]
	};
	expect((await guest('POST', path, input)).status).toBe(404);
	const response = await host('POST', path, input);
	expect(response.status).toBe(200);
	const { id, updatedAt } = await response.json();
	const sibling = await (await host('POST', path, { ...input, title: 'Sibling' })).json();
	const guestList = await guest('GET', 'branches/' + guestBranchId + '/announcements');
	expect(await guestList.json()).toEqual({ items: [], nextCursor: null });
	expect((await guest('PATCH', 'announcements/' + id, { updatedAt, title: 'Other' })).status).toBe(
		404
	);
	expect((await guest('DELETE', 'announcements/' + id)).status).toBe(404);
	const list = await host('GET', path);
	expect((await list.json()).items[0].alsoBranches).toEqual([{ id: guestBranchId, name: 'East' }]);
	const [audit] =
		await db.$client`select diff from audit_logs where entity_id = ${id} and action = 'announcement.created'`;
	expect(audit.diff.alsoBranchIds).toEqual({ after: [guestBranchId] });
	const edit = await host('PATCH', 'announcements/' + id, {
		updatedAt,
		title: 'Edited',
		alsoBranchIds: []
	});
	expect(edit.status).toBe(200);
	expect((await host('PATCH', 'announcements/' + id, { updatedAt, title: 'Stale' })).status).toBe(
		409
	);
	expect((await host('DELETE', 'announcements/' + id)).status).toBe(200);
	expect(await (await host('GET', path)).json()).toMatchObject({
		items: [{ id: sibling.id, title: 'Sibling', alsoBranches: [{ id: guestBranchId }] }],
		nextCursor: null
	});
});

test('pages by descending end date with a stable ID tie-breaker', async () => {
	const { host, hostBranchId } = await scheduleSetup();
	const path = 'branches/' + hostBranchId + '/announcements';
	const input = { title: 'Notice', body: 'News', showFrom: '2027-01-01' };
	for (const showUntil of ['2027-01-01', '2027-01-02', '2027-01-02']) {
		expect((await host('POST', path, { ...input, showUntil })).status).toBe(200);
	}
	const full = await (await host('GET', path)).json();
	const first = await (await host('GET', path + '?limit=1')).json();
	const rest = await (
		await host('GET', path + '?limit=2&cursor=' + encodeURIComponent(first.nextCursor))
	).json();
	expect(full.items.map((item: { showUntil: string }) => item.showUntil)).toEqual([
		'2027-01-02',
		'2027-01-02',
		'2027-01-01'
	]);
	expect([...first.items, ...rest.items]).toEqual(full.items);
	expect(rest.nextCursor).toBeNull();
});
