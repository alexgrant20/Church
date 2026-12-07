import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, auditLogs, roleAssignments, sessions } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import * as audit from '../audit/record';
import { createSession } from '../auth/session/session';
import { otherBranch, request, signIn } from '../person/test-fixtures';
import { staffSetup } from './test-fixtures';

beforeEach(resetDb);

test('staff endpoints require a signed-in superadmin including for an in-branch grant', async () => {
	const { cookie, personId, branchId } = await signIn();
	const grant = { personId, role: 'branch_admin', branchId, email: 'admin@example.com' };
	for (const [session, status] of [
		['', 401],
		[cookie, 403]
	] as const) {
		for (const response of [
			await request('POST', 'staff', session, grant),
			await request('GET', 'staff', session),
			await request('DELETE', 'staff/roles/' + crypto.randomUUID(), session)
		])
			expect(response.status).toBe(status);
	}
	expect(await db.$count(auditLogs)).toBe(0);
});

test('only the last removal suspends the account and revokes its sessions, and a new grant reactivates it', async () => {
	const { grant, remove, account, person, branchId, adminId } = await staffSetup();
	const first = await (await grant()).json();
	const second = await (await grant({ branchId: await otherBranch() })).json();
	const token = await db.transaction(async (tx) => {
		await tx.update(accounts).set({ passwordHash: 'set' }).where(eq(accounts.personId, person.id));
		await createSession(tx, person.id);
		return createSession(tx, person.id);
	});
	const cookie = 'grii_session=' + token;
	expect((await remove(second.id)).ok).toBe(true);
	expect((await account()).status).toBe('active');
	expect(await db.$count(sessions, eq(sessions.personId, person.id))).toBe(2);
	expect((await request('GET', 'auth/me', cookie)).status).toBe(200);
	expect((await remove(first.id)).ok).toBe(true);
	expect((await account()).status).toBe('suspended');
	expect((await request('GET', 'auth/me', cookie)).status).toBe(401);
	expect(await db.$count(sessions, eq(sessions.personId, person.id))).toBe(0);
	expect(await db.$count(sessions, eq(sessions.personId, adminId))).toBe(1);
	const [stored] = await db.select().from(roleAssignments).where(eq(roleAssignments.id, first.id));
	expect(stored.deletedAt).toBeInstanceOf(Date);
	const logs = await db
		.select()
		.from(auditLogs)
		.where(eq(auditLogs.entityId, first.id))
		.orderBy(auditLogs.id);
	expect(logs).toMatchObject([
		{
			action: 'staff.role_granted',
			branchId,
			actorPersonId: adminId,
			diff: {
				personId: { after: person.id },
				role: { after: 'branch_admin' },
				branchId: { after: branchId }
			}
		},
		{
			action: 'staff.role_removed',
			branchId,
			actorPersonId: adminId,
			diff: { deletedAt: { before: null, after: stored.deletedAt!.toISOString() } }
		}
	]);
	expect((await remove(first.id)).status).toBe(404);
	expect((await grant()).ok).toBe(true);
	expect((await account()).status).toBe('active');
	expect(await db.$count(sessions, eq(sessions.personId, person.id))).toBe(0);
});

test('email and live role collisions return a field error without a partial grant', async () => {
	const { grant, account, person } = await staffSetup();
	const taken = await grant({ email: ' ADMIN@Example.com ' });
	expect(taken.status).toBe(400);
	expect(await taken.json()).toEqual({
		code: 'error_invalid',
		fields: { email: 'error_email_taken' }
	});
	expect(await account()).toBeUndefined();
	expect(await db.$count(roleAssignments, eq(roleAssignments.personId, person.id))).toBe(0);
	expect(await db.$count(auditLogs)).toBe(0);
	expect((await grant()).ok).toBe(true);
	expect((await grant()).status).toBe(400);
	expect(await db.$count(roleAssignments, eq(roleAssignments.personId, person.id))).toBe(1);
});

test('granting another role requires the existing login email', async () => {
	const { grant, account, person } = await staffSetup();
	expect((await grant()).ok).toBe(true);
	const branchId = await otherBranch();
	for (const [email, error] of [
		[' ADMIN@Example.com ', 'error_email_taken'],
		['someone@example.com', 'error_email_mismatch']
	]) {
		const rejected = await grant({ branchId, email });
		expect(rejected.status).toBe(400);
		expect(await rejected.json()).toMatchObject({ fields: { email: error } });
	}
	expect((await account()).email).toBe('budi@mail.com');
	expect(await db.$count(roleAssignments, eq(roleAssignments.personId, person.id))).toBe(1);
});

test('account audits include only the fields created or changed by role grants and removals', async () => {
	const { grant, remove, person, adminId, branchId } = await staffSetup();
	const first = await (await grant()).json();
	const second = await (await grant({ branchId: await otherBranch() })).json();
	expect((await remove(second.id)).ok).toBe(true);
	expect((await remove(first.id)).ok).toBe(true);
	expect((await grant()).ok).toBe(true);
	const rows = await db
		.select()
		.from(auditLogs)
		.where(eq(auditLogs.entityId, person.id))
		.orderBy(auditLogs.id);
	expect(rows.map((row) => row.diff)).toEqual([
		{ email: { after: 'budi@mail.com' }, status: { after: 'active' } },
		{ status: { before: 'active', after: 'suspended' } },
		{ status: { before: 'suspended', after: 'active' } }
	]);
	expect(rows.map((row) => row.action)).toEqual([
		'staff.role_granted',
		'staff.role_removed',
		'staff.role_granted'
	]);
	for (const row of rows)
		expect(row).toMatchObject({ entityType: 'account', actorPersonId: adminId, branchId });
});

test('concurrent removals of the final two roles suspend the account', async () => {
	const { grant, remove, account, person } = await staffSetup();
	const first = await (await grant()).json();
	const second = await (await grant({ branchId: await otherBranch() })).json();
	await db.transaction((tx) => createSession(tx, person.id));
	const responses = await Promise.all([remove(first.id), remove(second.id)]);
	expect(responses.every((r) => r.ok)).toBe(true);
	expect((await account()).status).toBe('suspended');
	expect(await db.$count(sessions, eq(sessions.personId, person.id))).toBe(0);
});

test('the sole superadmin cannot remove their own superadmin role even with a branch role', async () => {
	const { remove, adminRole } = await staffSetup();
	const response = await remove(adminRole.id);
	expect(response.status).toBe(400);
	expect(await response.json()).toEqual({
		code: 'error_invalid',
		fields: { role: 'error_last_superadmin' }
	});
	expect(await db.$count(auditLogs)).toBe(0);
});

test('two superadmins removing their own roles concurrently leave one superadmin', async () => {
	const { grant, remove, adminRole, person } = await staffSetup();
	const other = await (await grant({ role: 'superadmin', branchId: null })).json();
	await db.update(accounts).set({ passwordHash: 'set' }).where(eq(accounts.personId, person.id));
	const token = await db.transaction((tx) => createSession(tx, person.id));
	const responses = await Promise.all([
		remove(adminRole.id),
		request('DELETE', 'staff/roles/' + other.id, 'grii_session=' + token)
	]);
	expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
	expect(await responses.find((r) => !r.ok)!.json()).toMatchObject({
		fields: { role: 'error_last_superadmin' }
	});
});

test('an audit failure rolls back removal, account suspension and session revocation', async () => {
	const { grant, remove, account, person } = await staffSetup();
	const role = await (await grant()).json();
	await db.transaction((tx) => createSession(tx, person.id));
	using log = spyOn(console, 'error').mockImplementation(() => {});
	using failed = spyOn(audit, 'recordAudit').mockRejectedValueOnce(new Error('Audit unavailable'));
	expect((await remove(role.id)).status).toBe(500);
	expect(failed).toHaveBeenCalledTimes(1);
	expect(log).toHaveBeenCalledTimes(1);
	expect(await account()).toMatchObject({ status: 'active' });
	expect(await db.$count(sessions, eq(sessions.personId, person.id))).toBe(1);
	expect((await remove(role.id)).ok).toBe(true);
});
