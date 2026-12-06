import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { resetDb } from './test-setup';
import { db } from './client';
import { accounts, branches, households, loginThrottles, people } from './schema';

const sql = db.$client;
beforeEach(resetDb);

async function insertBranch(code = 'JKT') {
	const [branch] = await sql<{ id: string }[]>`
		insert into branches (code, name, address_line, city, timezone)
		values (${code}, 'Central', 'Main Street', 'Jakarta', 'Asia/Jakarta') returning id
	`;
	return branch.id;
}

async function createHousehold() {
	const branchId = await insertBranch();
	const [household] = await sql<
		{ id: string }[]
	>`insert into households default values returning id`;
	return { branchId, householdId: household.id };
}

async function insertPerson(
	{ branchId, householdId }: { branchId: string; householdId: string },
	relation: 'head' | 'other'
) {
	const [person] = await sql<{ id: string }[]>`
		insert into people (full_name, sex, birth_date, address_line, city,
			home_branch_id, household_id, household_relation)
		values ('Alex', 'male', '1980-01-01', 'Main Street', 'Jakarta',
			${branchId}, ${householdId}, ${relation}) returning id
	`;
	return person.id;
}

test('a household can have only one live head', async () => {
	const household = await createHousehold();
	await insertPerson(household, 'head');
	await expect(insertPerson(household, 'head')).rejects.toMatchObject({
		code: '23505',
		constraint_name: 'people_one_head_per_household'
	});
});

test('a removed head leaves room for a new head', async () => {
	const household = await createHousehold();
	const first = await insertPerson(household, 'head');
	await sql`update people set deleted_at = now() where id = ${first}`;
	expect(await insertPerson(household, 'head')).not.toBe(first);
});

test('branch codes must be uppercase', async () => {
	await expect(insertBranch('jkt')).rejects.toMatchObject({ code: '23514' });
});

test('Postgres generates UUID v7 branch IDs', async () => {
	expect((await insertBranch())[14]).toBe('7');
});

test('a superadmin cannot have a branch', async () => {
	const household = await createHousehold();
	const personId = await insertPerson(household, 'other');
	await expect(sql`
		insert into role_assignments (person_id, role, branch_id)
		values (${personId}, 'superadmin', ${household.branchId})
	`).rejects.toMatchObject({ code: '23514' });
});

test('a branch admin must have a branch', async () => {
	const personId = await insertPerson(await createHousehold(), 'other');
	await expect(sql`
		insert into role_assignments (person_id, role) values (${personId}, 'branch_admin')
	`).rejects.toMatchObject({ code: '23514' });
});

test('a superadmin role is unique while live and can be granted again after removal', async () => {
	const personId = await insertPerson(await createHousehold(), 'other');
	const grant = () => sql<{ id: string }[]>`
		insert into role_assignments (person_id, role) values (${personId}, 'superadmin') returning id
	`;
	const [first] = await grant();
	await expect(grant()).rejects.toMatchObject({ code: '23505' });
	await sql`update role_assignments set deleted_at = now() where id = ${first.id}`;
	const [second] = await grant();
	expect(second.id).not.toBe(first.id);
});

test('two people cannot share a login email', async () => {
	const household = await createHousehold();
	const first = await insertPerson(household, 'head');
	const second = await insertPerson(household, 'other');
	await sql`insert into accounts (person_id, email, status) values (${first}, 'a@b.co', 'active')`;
	await expect(sql`
		insert into accounts (person_id, email, status) values (${second}, 'a@b.co', 'active')
	`).rejects.toMatchObject({ code: '23505' });
});

test('Drizzle refreshes updatedAt for each table that tracks edits', async () => {
	const { branchId, householdId } = await createHousehold();
	const personId = await insertPerson({ branchId, householdId }, 'head');
	const previous = new Date('2000-01-01T00:00:00Z');
	const identifierHash = 'a'.repeat(64);
	await db.update(branches).set({ updatedAt: previous }).where(eq(branches.id, branchId));
	await db.update(households).set({ updatedAt: previous }).where(eq(households.id, householdId));
	await db.update(people).set({ updatedAt: previous }).where(eq(people.id, personId));
	await db.insert(accounts).values({ personId, email: 'a@b.co', updatedAt: previous });
	await db.insert(loginThrottles).values({ identifierHash, updatedAt: previous });

	const updates = await Promise.all([
		db.update(branches).set({ city: 'New City' }).where(eq(branches.id, branchId)).returning(),
		db
			.update(households)
			.set({ deletedAt: new Date() })
			.where(eq(households.id, householdId))
			.returning(),
		db.update(people).set({ nickname: 'Al' }).where(eq(people.id, personId)).returning(),
		db
			.update(accounts)
			.set({ status: 'suspended' })
			.where(eq(accounts.personId, personId))
			.returning(),
		db
			.update(loginThrottles)
			.set({ failedCount: 1 })
			.where(eq(loginThrottles.identifierHash, identifierHash))
			.returning()
	]);
	for (const [row] of updates) expect(row.updatedAt.getTime()).toBeGreaterThan(previous.getTime());
});
