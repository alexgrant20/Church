import { beforeEach, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, auditLogs, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { request, seedHousehold } from '../person/test-fixtures';
import { staffSetup } from '../staff/test-fixtures';
import { ensureAccount } from './service';

beforeEach(resetDb);

test('staff giving a person an email creates their account', async () => {
	const { cookie, person } = await staffSetup();
	const response = await request('PATCH', 'people/' + person.id, cookie, {
		email: 'budi@mail.id',
		updatedAt: person.updatedAt
	});
	expect(response.status).toBe(200);
	const [account] = await db.select().from(accounts).where(eq(accounts.personId, person.id));
	expect(account).toMatchObject({ status: 'active', passwordHash: null });
	const created = await db
		.select()
		.from(auditLogs)
		.where(and(eq(auditLogs.action, 'account.created'), eq(auditLogs.entityId, person.id)));
	expect(created).toHaveLength(1);
});

test('an email another live person has is refused', async () => {
	const { cookie, person, branchId } = await staffSetup();
	await seedHousehold(branchId, [{ email: 'taken@mail.id' }]);
	const response = await request('PATCH', 'people/' + person.id, cookie, {
		email: 'Taken@Mail.id',
		updatedAt: person.updatedAt
	});
	expect(response.status).toBe(400);
	expect((await response.json()).fields).toEqual({ email: 'error_email_taken' });
	expect(await db.$count(accounts, eq(accounts.personId, person.id))).toBe(0);
});

test('a role is granted only with the email the person already has', async () => {
	const { grant, person } = await staffSetup();
	await db.update(people).set({ email: 'budi@mail.id' }).where(eq(people.id, person.id));
	const response = await grant({ email: 'other@mail.id' });
	expect(response.status).toBe(400);
	expect((await response.json()).fields).toEqual({ email: 'error_email_mismatch' });
});

test('granting a role to a person without an email gives them that email', async () => {
	const { grant, person } = await staffSetup();
	expect((await grant()).ok).toBe(true);
	const [stored] = await db.select().from(people).where(eq(people.id, person.id));
	expect(stored.email).toBe('budi@mail.com');
	const updated = await db
		.select()
		.from(auditLogs)
		.where(and(eq(auditLogs.action, 'person.updated'), eq(auditLogs.entityId, person.id)));
	expect(updated.map((row) => row.diff)).toEqual([
		{ email: { before: null, after: 'budi@mail.com' } }
	]);
});

test('an account that already exists keeps its language', async () => {
	const { cookie, person } = await staffSetup();
	await request('PATCH', 'people/' + person.id, cookie, {
		email: 'budi@mail.id',
		updatedAt: person.updatedAt
	});
	const of = eq(accounts.personId, person.id);
	await db.update(accounts).set({ locale: 'id' }).where(of);
	await db.transaction((tx) =>
		ensureAccount(tx, person.id, { ...person, email: 'budi@mail.id' }, 'en')
	);
	expect(await db.select({ locale: accounts.locale }).from(accounts).where(of)).toEqual([
		{ locale: 'id' }
	]);
});
