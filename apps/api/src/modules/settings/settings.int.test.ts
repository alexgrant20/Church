import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, auditLogs, roleAssignments, settings } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import { seedHousehold } from '../person/test-fixtures';
import { lockSetting } from './repository';
import { getSetting, getSettings, setSetting } from './service';
import { request, seedSettingsStaff } from './test-fixtures';

beforeEach(resetDb);

test('a reset follows the church value even after the church value changes again', async () => {
	const { admin, superadmin, branchId, cookie } = await seedSettingsStaff();
	const key = 'events.holdMinutes';
	expect(await getSetting(key, branchId)).toBe(10);
	await setSetting(superadmin, key, null, 15);
	expect(await getSetting(key, branchId)).toBe(15);
	await setSetting(admin, key, branchId, 20);
	expect(await getSetting(key, branchId)).toBe(20);
	const reset = await request('DELETE', '/settings/' + key + '?branchId=' + branchId, cookie);
	expect(reset.status).toBe(200);
	expect(await getSetting(key, branchId)).toBe(15);
	await setSetting(superadmin, key, null, 25);
	const response = await request('GET', '/settings?branchId=' + branchId, cookie);
	expect(response.status).toBe(200);
	expect((await response.json())[key]).toEqual({ value: 25, source: 'church' });
});

test('invalid stored settings warn once per row and fall through to the next level', async () => {
	const { superadmin, branchId } = await seedSettingsStaff();
	const key = 'checkIn.opensMinutes';
	await db.insert(settings).values({ key, branchId, value: 300 });
	using warn = spyOn(console, 'warn').mockImplementation(() => {});
	expect(await getSetting(key, branchId)).toBe(60);
	await setSetting(superadmin, key, null, 55);
	expect((await getSettings(branchId))[key]).toEqual({ value: 55, source: 'church' });
	expect(warn).toHaveBeenCalledTimes(1);
});

test('branch writes are scoped, validated and audited in order', async () => {
	const { branchId, otherBranchId, cookie } = await seedSettingsStaff();
	const key = 'checkIn.opensMinutes';
	const put = (id: string | null, value: number, setting = key) =>
		request('PUT', '/settings/' + setting, cookie, { branchId: id, value });
	expect((await put(null, 25)).status).toBe(403);
	expect((await put(otherBranchId, 25)).status).toBe(404);
	const unknown = await put(branchId, 25, 'unknown.key');
	expect(unknown.status).toBe(400);
	expect(await unknown.json()).toMatchObject({ code: 'error_invalid' });
	const invalid = await put(branchId, 241);
	expect(invalid.status).toBe(400);
	expect(await invalid.json()).toEqual({
		code: 'error_invalid',
		fields: { value: 'error_invalid' }
	});
	expect((await put(branchId, 30)).status).toBe(200);
	expect((await put(branchId, 35)).status).toBe(200);
	const logs = await db
		.select()
		.from(auditLogs)
		.where(eq(auditLogs.action, 'setting.set'))
		.orderBy(auditLogs.id);
	expect(logs.map((row) => row.diff)).toEqual([
		{ value: { after: 30 } },
		{ value: { before: 30, after: 35 } }
	]);
});

test('counter instructions reject text that Postgres cannot store', async () => {
	const { branchId, cookie } = await seedSettingsStaff();
	for (const value of ['Pay at\0 church', 'Pay at\ud800 church']) {
		const response = await request('PUT', '/settings/payments.counterInstructions', cookie, {
			branchId,
			value
		});
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ fields: { value: 'error_invalid' } });
	}
	expect(await db.$count(settings)).toBe(0);
});

test('concurrent setting requests both succeed with one live value', async () => {
	const { cookie, branchId } = await seedSettingsStaff();
	const {
		people: [secondAdmin]
	} = await seedHousehold(branchId, [{ email: 'settings@example.test' }]);
	await db.insert(accounts).values({ personId: secondAdmin.id, passwordHash: 'set' });
	await db
		.insert(roleAssignments)
		.values({ personId: secondAdmin.id, role: 'branch_admin', branchId });
	const token = await db.transaction((tx) => createSession(tx, secondAdmin.id));
	const save = (cookie: string, value: number) =>
		request('PUT', '/settings/events.holdMinutes', cookie, { branchId, value });
	const responses = await Promise.all([save(cookie, 15), save('grii_session=' + token, 20)]);
	expect(responses.map((r) => r.status)).toEqual([200, 200]);
	expect(await db.$count(settings, isNull(settings.deletedAt))).toBe(1);
	expect(await db.$count(settings)).toBe(2);
});

test('the advisory lock uses the same scope for either case of a branch UUID', async () => {
	const branchId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
	const key = 'events.holdMinutes';
	await db.transaction(async (tx) => {
		await lockSetting(tx, key, branchId.toUpperCase());
		const [row] = await db.execute<{ acquired: boolean }>(
			sql`select pg_try_advisory_xact_lock(hashtext(${key} || ${branchId})) as acquired`
		);
		expect(row.acquired).toBe(false);
	});
});

test('saving the stored value again writes no new row and no audit', async () => {
	const { superadmin } = await seedSettingsStaff();
	await setSetting(superadmin, 'events.holdMinutes', null, 15);
	await setSetting(superadmin, 'events.holdMinutes', null, 15);
	expect(await db.select().from(settings)).toHaveLength(1);
	const audits = await db.select().from(auditLogs).where(eq(auditLogs.action, 'setting.set'));
	expect(audits).toHaveLength(1);
});
