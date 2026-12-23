import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { resetDb } from '../../../db/test-setup';
import { otherBranch, request, signIn } from '../../person/test-fixtures';
import { scheduleStaff } from '../../schedule/test-fixtures';
import { setSetting } from '../../settings/service';
import { eventFields, makeEvent } from './test-fixtures';

beforeEach(resetDb);

test('creates a draft in branch currency and audits after values only', async () => {
	const { actor, branchId, cookie } = await signIn();
	const first = await makeEvent(cookie, branchId);
	await setSetting(actor, 'payments.currency', branchId, 'SGD');
	const second = await makeEvent(cookie, branchId);
	for (const [id, currency] of [
		[first, 'IDR'],
		[second, 'SGD']
	]) {
		const response = await request('GET', 'events/' + id, cookie);
		expect(await response.json()).toMatchObject({ status: 'draft', currency, branchId });
		const [row] =
			await db.$client`select diff from audit_logs where action = 'event.created' and entity_id = ${id}`;
		expect(row.diff.currency).toEqual({ after: currency });
		expect(
			Object.values(row.diff).every((field) => Object.keys(field as object).join() === 'after')
		).toBe(true);
	}
});

test('branch scope separates staff reads and writes', async () => {
	const { branchId, cookie } = await signIn();
	const other = await otherBranch();
	const pastor = await scheduleStaff(branchId, 'Test Pastor', 'pastor', other);
	const id = await makeEvent(cookie, branchId);
	expect(
		(await request('POST', 'events', cookie, { ...eventFields, branchId: other })).status
	).toBe(404);
	expect((await pastor.send('POST', 'events', { ...eventFields, branchId })).status).toBe(404);
	expect((await pastor.send('PATCH', 'events/' + id, { title: 'Changed' })).status).toBe(404);
	expect((await pastor.send('POST', 'events/' + id + '/publish')).status).toBe(404);
	expect((await pastor.send('GET', 'events/' + id)).status).toBe(200);
	expect(
		(await (await pastor.send('GET', 'events?branchId=' + branchId)).json()).items
	).toMatchObject([{ id }]);
	expect((await pastor.send('GET', 'events?branchId=' + other)).status).toBe(404);
});

test('publish checks sessions, tickets and the last session end, then audits the transition', async () => {
	const { branchId, cookie } = await signIn();
	const id = await makeEvent(cookie, branchId);
	const publish = () => request('POST', 'events/' + id + '/publish', cookie);
	expect(await (await publish()).json()).toMatchObject({
		fields: { sessions: 'error_needs_session' }
	});
	await db.$client`insert into event_sessions (event_id, name, starts_at, ends_at) values (${id}, 'Saturday', '2027-01-05T00:00Z', '2027-01-06T00:00Z')`;
	expect(await (await publish()).json()).toMatchObject({
		fields: { ticketTypes: 'error_needs_ticket_type' }
	});
	await db.$client`insert into ticket_types (event_id, name, price) values (${id}, 'General', 0)`;
	expect(await (await publish()).json()).toMatchObject({
		fields: { bookingClosesAt: 'error_after_last_session' }
	});
	expect(
		(
			await request('PATCH', 'events/' + id, cookie, {
				bookingClosesAt: '2027-01-06T00:00:00.000Z'
			})
		).status
	).toBe(200);
	expect((await publish()).status).toBe(200);
	expect(await (await request('GET', 'events/' + id, cookie)).json()).toMatchObject({
		status: 'published'
	});
	const [row] =
		await db.$client`select diff from audit_logs where action = 'event.published' and entity_id = ${id}`;
	expect(row.diff).toEqual({ status: { before: 'draft', after: 'published' } });
});

test('branch events include the earliest live session start, or null without sessions', async () => {
	const { branchId, cookie } = await signIn();
	const scheduled = await makeEvent(cookie, branchId);
	const empty = await makeEvent(cookie, branchId);
	await db.$client`insert into event_sessions (event_id, name, starts_at, ends_at, deleted_at) values
		(${scheduled}, 'Later', '2027-07-13T00:00Z', '2027-07-13T01:00Z', null),
		(${scheduled}, 'First', '2027-07-12T00:00Z', '2027-07-12T01:00Z', null),
		(${scheduled}, 'Removed', '2027-07-11T00:00Z', '2027-07-11T01:00Z', now())`;
	const response = await request('GET', 'events?branchId=' + branchId, cookie);
	expect(response.status).toBe(200);
	expect((await response.json()).items).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ id: scheduled, firstStartsAt: '2027-07-12T00:00:00.000Z' }),
			expect.objectContaining({ id: empty, firstStartsAt: null })
		])
	);
});

test('branch events are ordered by their first session, across pages', async () => {
	const { branchId, cookie } = await signIn();
	const august = await makeEvent(cookie, branchId);
	const september = await makeEvent(cookie, branchId);
	const july = await makeEvent(cookie, branchId);
	const undated = [await makeEvent(cookie, branchId), await makeEvent(cookie, branchId)].sort();
	await db.$client`insert into event_sessions (event_id, name, starts_at, ends_at) values
		(${august}, 'August', '2027-08-12T00:00Z', '2027-08-12T01:00Z'),
		(${september}, 'September', '2027-09-12T00:00Z', '2027-09-12T01:00Z'),
		(${july}, 'July', '2027-07-12T00:00Z', '2027-07-12T01:00Z')`;
	await db.$client`insert into event_sessions (event_id, name, starts_at, ends_at, deleted_at)
		values (${undated[0]}, 'Removed', '2027-10-12T00:00Z', '2027-10-12T01:00Z', now())`;
	const ids: string[] = [];
	let cursor = '';
	do {
		const path = 'events?limit=1&branchId=' + branchId + cursor;
		const page = await (await request('GET', path, cookie)).json();
		ids.push(...page.items.map(({ id }: { id: string }) => id));
		cursor = page.nextCursor ? '&cursor=' + encodeURIComponent(page.nextCursor) : '';
	} while (cursor);
	// Without a live session an event stands where its booking closes, which is before July here.
	expect(ids).toEqual([...undated, july, august, september]);
});

test('updates the shown-on set and omits the owning branch', async () => {
	const { branchId, cookie } = await signIn();
	const other = await otherBranch();
	const id = await makeEvent(cookie, branchId, { alsoBranchIds: [branchId, other] });
	const shares = async () => [
		...(await db.$client`select branch_id from event_branches where event_id = ${id} and deleted_at is null`)
	];
	expect(await shares()).toEqual([{ branch_id: other }]);
	expect((await request('PATCH', 'events/' + id, cookie, { alsoBranchIds: [] })).status).toBe(200);
	expect(await shares()).toEqual([]);
	expect((await request('PATCH', 'events/' + id, cookie, { alsoBranchIds: [other] })).status).toBe(
		200
	);
	expect(await shares()).toEqual([{ branch_id: other }]);
});

test('patching a title preserves configured limits and shown-on branches', async () => {
	const { branchId, cookie } = await signIn();
	const other = await otherBranch();
	const id = await makeEvent(cookie, branchId, {
		audience: 'members',
		quota: 12,
		alsoBranchIds: [other]
	});
	const path = 'events/' + id;
	expect((await request('PATCH', path, cookie, { title: 'Changed' })).status).toBe(200);
	expect(await (await request('GET', path, cookie)).json()).toMatchObject({
		title: 'Changed',
		audience: 'members',
		quota: 12,
		alsoBranchIds: [other]
	});
});
