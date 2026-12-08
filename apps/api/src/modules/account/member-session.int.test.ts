import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, roleAssignments } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import { staffSetup } from '../staff/test-fixtures';

beforeEach(resetDb);

async function memberCookie(personId: string) {
	await db.update(accounts).set({ passwordHash: 'set' }).where(eq(accounts.personId, personId));
	return 'grii_session=' + (await db.transaction((tx) => createSession(tx, personId)));
}

test('removing the last role keeps the account as a member login', async () => {
	const { grant, remove, account, person } = await staffSetup();
	const role = await (await grant()).json();
	const cookie = await memberCookie(person.id);
	expect((await remove(role.id)).ok).toBe(true);
	expect((await account()).status).toBe('active');
	const me = await request('GET', 'auth/me', cookie);
	expect(me.status).toBe(200);
	expect((await me.json()).roles).toEqual([]);
});

test('a member session cannot open staff screens', async () => {
	const { branchId } = await signIn();
	const {
		people: [member]
	} = await seedHousehold(branchId, [{ email: 'member@mail.id' }]);
	await db.insert(accounts).values({ personId: member.id });
	const cookie = await memberCookie(member.id);
	for (const path of ['people', 'branches', 'staff']) {
		expect((await request('GET', path, cookie)).status).toBe(403);
	}
	expect(await db.$count(roleAssignments, eq(roleAssignments.personId, member.id))).toBe(0);
});

test('removing a person suspends their account and ends their sessions', async () => {
	const { branchId, cookie } = await signIn();
	const {
		people: [, member]
	} = await seedHousehold(branchId, [{}, { email: 'member@mail.id' }]);
	await db.insert(accounts).values({ personId: member.id });
	const memberSession = await memberCookie(member.id);
	expect((await request('DELETE', 'people/' + member.id, cookie)).ok).toBe(true);
	const [stored] = await db.select().from(accounts).where(eq(accounts.personId, member.id));
	expect(stored.status).toBe('suspended');
	const me = await request('GET', 'auth/me', memberSession);
	expect(me.status).toBe(401);
	expect(await me.json()).toEqual({ code: 'error_signed_out' });
});
