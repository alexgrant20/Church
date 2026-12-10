import { beforeEach, expect, test } from 'bun:test';
import { eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, paymentAccounts } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import {
	hasPaymentAccount,
	resolvePaymentAccount,
	setPaymentAccount
} from './payment-account-service';
import { request, seedSettingsStaff } from './test-fixtures';

beforeEach(resetDb);

const clientKey = 'example-client';
const churchKey = 'example-church-server-key-1234';
const branchKey = 'example-branch-server-key-4321';
const path = '/payment-accounts';

test('a branch prefers its own account, then the church account, then none', async () => {
	const { superadmin, branchId, otherBranchId, cookie, grantSuperadmin } =
		await seedSettingsStaff();
	await grantSuperadmin();
	expect(await hasPaymentAccount(branchId)).toBe(false);
	expect(await resolvePaymentAccount(branchId)).toBeNull();
	await setPaymentAccount(superadmin, {
		branchId: null,
		isProduction: false,
		clientKey,
		serverKey: churchKey
	});
	expect(await resolvePaymentAccount(branchId)).toMatchObject({
		serverKey: churchKey,
		isProduction: false
	});
	const saved = await request('PUT', path, cookie, {
		branchId,
		isProduction: true,
		clientKey,
		serverKey: branchKey
	});
	expect(saved.status).toBe(200);
	expect(await saved.text()).not.toContain(branchKey);
	expect(await resolvePaymentAccount(branchId)).toMatchObject({
		serverKey: branchKey,
		isProduction: true
	});
	expect(await resolvePaymentAccount(otherBranchId)).toMatchObject({ serverKey: churchKey });
	expect(await hasPaymentAccount(branchId)).toBe(true);
	const removed = await request('DELETE', path + '?branchId=' + branchId, cookie);
	expect(removed.status).toBe(200);
	expect(await resolvePaymentAccount(branchId)).toMatchObject({ serverKey: churchKey });
	expect(await db.$count(paymentAccounts, isNull(paymentAccounts.deletedAt))).toBe(1);
	expect(await db.$count(paymentAccounts)).toBe(2);
});

test('only superadmins manage accounts and the first save requires a server key', async () => {
	const { branchId, cookie, grantSuperadmin } = await seedSettingsStaff();
	const body = { branchId, isProduction: false, clientKey };
	for (const method of ['GET', 'PUT', 'DELETE']) {
		expect((await request(method, path, cookie, method === 'PUT' ? body : undefined)).status).toBe(
			403
		);
	}
	await grantSuperadmin();
	const missing = await request('PUT', path, cookie, body);
	expect(missing.status).toBe(400);
	expect(await missing.json()).toMatchObject({ fields: { serverKey: 'error_required' } });
});

test('omitted and blank keys keep the saved secret and lists and diffs omit it', async () => {
	const { superadmin, branchId, cookie, grantSuperadmin } = await seedSettingsStaff();
	await grantSuperadmin();
	const body = { branchId, isProduction: false, clientKey };
	await setPaymentAccount(superadmin, { ...body, serverKey: branchKey });
	await setPaymentAccount(superadmin, { ...body, isProduction: true });
	await setPaymentAccount(superadmin, { ...body, isProduction: true, serverKey: ' ' });
	expect(await resolvePaymentAccount(branchId)).toMatchObject({
		serverKey: branchKey,
		isProduction: true
	});
	const response = await request('GET', path, cookie);
	const json = await response.text();
	expect(response.status).toBe(200);
	expect(json).not.toContain(branchKey);
	expect(JSON.parse(json)).toEqual([
		{ ...body, isProduction: true, serverKeySet: true, serverKeyLast4: '4321' }
	]);
	const logs = await db
		.select({ diff: auditLogs.diff })
		.from(auditLogs)
		.where(eq(auditLogs.action, 'payment_account.set'))
		.orderBy(auditLogs.id);
	expect(logs).toHaveLength(2);
	expect(JSON.stringify(logs)).not.toMatch(/serverKey"|cipher|example-branch-server-key/);
	expect(logs[1].diff).toEqual({ isProduction: { before: false, after: true } });
});

test('a rotated server key shows in the audit log by its last 4 only', async () => {
	const { superadmin, branchId, grantSuperadmin } = await seedSettingsStaff();
	await grantSuperadmin();
	const body = { branchId, isProduction: false, clientKey };
	await setPaymentAccount(superadmin, { ...body, serverKey: 'first-key-1111' });
	await setPaymentAccount(superadmin, { ...body, serverKey: 'second-key-2222' });
	const logs = await db
		.select({ diff: auditLogs.diff })
		.from(auditLogs)
		.where(eq(auditLogs.action, 'payment_account.set'))
		.orderBy(auditLogs.id);
	expect(logs[1].diff).toEqual({ serverKeyLast4: { before: '1111', after: '2222' } });
	expect(JSON.stringify(logs)).not.toMatch(/first-key|second-key/);
});
