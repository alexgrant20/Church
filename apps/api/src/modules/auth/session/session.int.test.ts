import { beforeEach, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { accounts, branches, roleAssignments, sessions } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { createSession, endAllSessions, readSession } from './session';
import { email, password, request, responseCookie, seedStaff } from '../test-fixtures';

beforeEach(resetDb);

test('session tokens are hashed and expiry slides at most hourly', async () => {
	const { personId } = await seedStaff();
	const token = await db.transaction((tx) => createSession(tx, personId));
	const id = createHash('sha256').update(token).digest('hex');
	const expiry = async () =>
		(
			await db.select({ at: sessions.expiresAt }).from(sessions).where(eq(sessions.id, id))
		)[0].at.getTime();
	const initial = await expiry();
	expect(initial - Date.now()).toBeWithin(43_195_000, 43_200_100);
	expect(await readSession(token)).toMatchObject({ personId });
	expect(await expiry()).toBe(initial);
	await db
		.update(sessions)
		.set({ expiresAt: new Date(initial - 3_660_000) })
		.where(eq(sessions.id, id));
	const refreshed = await request('me', undefined, 'grii_session=' + token);
	expect(refreshed.status).toBe(200);
	expect(responseCookie(refreshed, 'grii_session').header).toMatch(/Max-Age=43200/i);
	const next = await request('me', undefined, 'grii_session=' + token);
	expect(next.headers.has('set-cookie')).toBe(false);
	expect(await expiry()).toBeGreaterThanOrEqual(initial);
	await db
		.update(sessions)
		.set({ expiresAt: new Date(Date.now() - 1000) })
		.where(eq(sessions.id, id));
	expect(await readSession(token)).toBeNull();
});

test('ending all sessions revokes every token for the person', async () => {
	const { personId } = await seedStaff();
	const first = await db.transaction((tx) => createSession(tx, personId));
	const second = await db.transaction((tx) => createSession(tx, personId));
	await db.transaction((tx) => endAllSessions(tx, personId));
	expect(await readSession(first)).toBeNull();
	expect(await readSession(second)).toBeNull();
});

test('me reads current roles and excludes removed branches on every request', async () => {
	const { personId, branchId } = await seedStaff();
	const token = await db.transaction((tx) => createSession(tx, personId));
	const me = () => request('me', undefined, 'grii_session=' + token);
	await db.insert(roleAssignments).values({ personId, role: 'superadmin' });
	const roles = (await (await me()).json()).roles;
	expect(roles).toHaveLength(2);
	expect(roles).toContainEqual({ role: 'superadmin', branchId: null, branchName: null });
	await db.update(branches).set({ deletedAt: new Date() }).where(eq(branches.id, branchId));
	expect((await (await me()).json()).roles).toEqual([
		{ role: 'superadmin', branchId: null, branchName: null }
	]);
	await db
		.update(roleAssignments)
		.set({ deletedAt: new Date() })
		.where(eq(roleAssignments.role, 'superadmin'));
	expect((await me()).status).toBe(401);
	const login = await request('login', { email, password });
	expect(await login.json()).toEqual({ code: 'error_invalid_credentials' });
});

test('an existing session stops authenticating a suspended account', async () => {
	const { personId } = await seedStaff();
	const token = await db.transaction((tx) => createSession(tx, personId));
	await db.update(accounts).set({ status: 'suspended' }).where(eq(accounts.personId, personId));
	expect((await request('me', undefined, 'grii_session=' + token)).status).toBe(401);
});
