import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { resetDb } from './test-setup';
import { db } from './client';
import { accounts, branches, households, loginThrottles, people } from './schema';
import { sealIdentity } from '../modules/person/identity';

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

type PersonExtras = {
	email?: string;
	identityType?: 'nik' | 'passport' | null;
	identityCipher?: Buffer | null;
	identityHash?: Buffer | null;
	identityMasked?: string | null;
	countryCode?: string;
	provinceCode?: string | null;
	cityCode?: string | null;
	cityName?: string | null;
};

async function insertPerson(
	{ branchId, householdId }: { branchId: string; householdId: string },
	relation: 'head' | 'other',
	extras: PersonExtras = {}
) {
	const place = {
		countryCode: 'ID',
		provinceCode: '31',
		cityCode: '31.71',
		cityName: null,
		...extras
	};
	const [person] = await sql<{ id: string; member_id: string }[]>`
		insert into people (full_name, sex, birth_date, address_line, country_code, province_code,
			city_code, city_name, email, identity_type, identity_cipher, identity_hash, identity_masked,
			home_branch_id, household_id, household_relation)
		values ('Alex', 'male', '1980-01-01', 'Main Street', ${place.countryCode},
			${place.provinceCode}, ${place.cityCode}, ${place.cityName}, ${extras.email ?? null},
			${extras.identityType ?? null}, ${extras.identityCipher ?? null},
			${extras.identityHash ?? null}, ${extras.identityMasked ?? null},
			${branchId}, ${householdId}, ${relation}) returning id, member_id
	`;
	return person;
}

async function insertPersonId(...args: Parameters<typeof insertPerson>) {
	return (await insertPerson(...args)).id;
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
	const first = await insertPersonId(household, 'head');
	await sql`update people set deleted_at = now() where id = ${first}`;
	expect(await insertPersonId(household, 'head')).not.toBe(first);
});

test('branch codes must be uppercase', async () => {
	await expect(insertBranch('jkt')).rejects.toMatchObject({ code: '23514' });
});

test('Postgres generates UUID v7 branch IDs', async () => {
	expect((await insertBranch())[14]).toBe('7');
});

test('a superadmin cannot have a branch', async () => {
	const household = await createHousehold();
	const personId = await insertPersonId(household, 'other');
	await expect(sql`
		insert into role_assignments (person_id, role, branch_id)
		values (${personId}, 'superadmin', ${household.branchId})
	`).rejects.toMatchObject({ code: '23514' });
});

test('a branch admin must have a branch', async () => {
	const personId = await insertPersonId(await createHousehold(), 'other');
	await expect(sql`
		insert into role_assignments (person_id, role) values (${personId}, 'branch_admin')
	`).rejects.toMatchObject({ code: '23514' });
});

test('a superadmin role is unique while live and can be granted again after removal', async () => {
	const personId = await insertPersonId(await createHousehold(), 'other');
	const grant = () => sql<{ id: string }[]>`
		insert into role_assignments (person_id, role) values (${personId}, 'superadmin') returning id
	`;
	const [first] = await grant();
	await expect(grant()).rejects.toMatchObject({ code: '23505' });
	await sql`update role_assignments set deleted_at = now() where id = ${first.id}`;
	const [second] = await grant();
	expect(second.id).not.toBe(first.id);
});

test('a pastor can serve at only one branch while also holding a branch admin role', async () => {
	const home = await createHousehold();
	const personId = await insertPersonId(home, 'other');
	const otherBranch = await insertBranch('BDG');
	const grant = (branchId: string, role = 'pastor') => sql<{ id: string }[]>`
		insert into role_assignments (person_id, role, branch_id)
		values (${personId}, ${role}, ${branchId}) returning id
	`;
	const [first] = await grant(home.branchId);
	await expect(grant(otherBranch)).rejects.toMatchObject({
		code: '23505',
		constraint_name: 'role_assignments_one_pastor'
	});
	expect(await grant(home.branchId, 'branch_admin')).toHaveLength(1);
	await sql`update role_assignments set deleted_at = now() where id = ${first.id}`;
	expect(await grant(otherBranch)).toHaveLength(1);
});

test('live emails are unique', async () => {
	const household = await createHousehold();
	await insertPerson(household, 'head', { email: 'a@x.id' });
	await expect(insertPerson(household, 'other', { email: 'a@x.id' })).rejects.toMatchObject({
		code: '23505',
		constraint_name: 'people_email_live'
	});
});

test('member ids come from one sequence', async () => {
	const household = await createHousehold();
	const first = await insertPerson(household, 'head');
	const second = await insertPerson(household, 'other');
	expect(first.member_id).toMatch(/^GRII-\d{6}$/);
	expect(Number(second.member_id.slice(5))).toBe(Number(first.member_id.slice(5)) + 1);
});

test('member id grows past six digits', async () => {
	const household = await createHousehold();
	await sql`select setval('member_id_seq', 999999)`;
	expect((await insertPerson(household, 'head')).member_id).toBe('GRII-1000000');
});

test('live identity numbers are unique', async () => {
	const household = await createHousehold();
	const nik = { identityType: 'nik', ...sealIdentity('nik', '3174010101010001') } as const;
	const first = await insertPersonId(household, 'head', nik);
	await expect(insertPerson(household, 'other', nik)).rejects.toMatchObject({
		code: '23505',
		constraint_name: 'people_identity_live'
	});
	await sql`update people set deleted_at = now() where id = ${first}`;
	expect(await insertPersonId(household, 'other', nik)).not.toBe(first);
});

test('identity columns go together', async () => {
	const household = await createHousehold();
	await expect(insertPerson(household, 'head', { identityType: 'nik' })).rejects.toMatchObject({
		code: '23514',
		constraint_name: 'people_identity_pair'
	});
});

test('indonesian address needs codes', async () => {
	const household = await createHousehold();
	const named = { provinceCode: null, cityCode: null, cityName: 'Jakarta' };
	await expect(insertPerson(household, 'head', named)).rejects.toMatchObject({
		code: '23514',
		constraint_name: 'people_location_shape'
	});
	expect(await insertPersonId(household, 'head', { ...named, countryCode: 'SG' })).toBeString();
});

test('location seed loaded', async () => {
	const [{ provinces }] = await sql`select count(*)::int provinces from provinces`;
	const [{ cities }] = await sql`select count(*)::int cities from cities`;
	const [jakarta] = await sql`select province_code from cities where code = '31.71'`;
	expect(provinces).toBe(38);
	expect(cities).toBeGreaterThan(500);
	expect(jakarta.province_code).toBe('31');
});

test('Drizzle refreshes updatedAt for each table that tracks edits', async () => {
	const { branchId, householdId } = await createHousehold();
	const personId = await insertPersonId({ branchId, householdId }, 'head');
	const previous = new Date('2000-01-01T00:00:00Z');
	const identifierHash = 'a'.repeat(64);
	await db.update(branches).set({ updatedAt: previous }).where(eq(branches.id, branchId));
	await db.update(households).set({ updatedAt: previous }).where(eq(households.id, householdId));
	await db.update(people).set({ updatedAt: previous }).where(eq(people.id, personId));
	await db.insert(accounts).values({ personId, updatedAt: previous });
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

test('a branch has one live registration link', async () => {
	const household = await createHousehold();
	const personId = await insertPersonId(household, 'head');
	const link = (token: string) => sql`
		insert into registration_links (branch_id, token, created_by_person_id)
		values (${household.branchId}, ${token}, ${personId})
	`;
	await link('first');
	await expect(link('second')).rejects.toMatchObject({
		code: '23505',
		constraint_name: 'registration_links_live_branch'
	});
	await sql`update registration_links set revoked_at = now()`;
	await link('second');
});

test('an addition registration names its household', async () => {
	const { branchId } = await createHousehold();
	await expect(sql`
		insert into registrations (branch_id, kind, payload, contact_email)
		values (${branchId}, 'addition', '{}', 'a@x.id')
	`).rejects.toMatchObject({ code: '23514', constraint_name: 'registrations_target_for_addition' });
});

async function scheduledService() {
	const household = await createHousehold();
	const speaker = await insertPersonId(household, 'head');
	return (
		start: string,
		end: string,
		options: { published?: boolean; noSpeaker?: boolean; removed?: boolean } = {}
	) => sql`
		insert into services (branch_id, name, starts_at, ends_at, language, status, speaker_person_id, deleted_at)
		values (${household.branchId}, 'Worship', ${start + 'Z'}, ${end + 'Z'}, 'en',
			${options.published ? 'published' : 'draft'}, ${options.noSpeaker ? null : speaker},
			${options.removed ? new Date().toISOString() : null})
		returning id
	`;
}

test('overlapping live services exclude the same speaker while touching ranges are allowed', async () => {
	const insert = await scheduledService();
	await insert('2027-02-07T10:00', '2027-02-07T12:00');
	await expect(insert('2027-02-07T11:00', '2027-02-07T13:00')).rejects.toMatchObject({
		code: '23P01',
		constraint_name: 'services_speaker_no_overlap'
	});
	expect(await insert('2027-02-07T12:00', '2027-02-07T13:00')).toHaveLength(1);
});

test('removed services leave room for overlapping bookings', async () => {
	const insert = await scheduledService();
	await insert('2027-02-07T10:00', '2027-02-07T12:00', { removed: true });
	expect(await insert('2027-02-07T11:00', '2027-02-07T13:00')).toHaveLength(1);
});

test('published services require a speaker', async () => {
	const insert = await scheduledService();
	await expect(
		insert('2027-02-07T10:00', '2027-02-07T12:00', { published: true, noSpeaker: true })
	).rejects.toMatchObject({
		code: '23514',
		constraint_name: 'services_published_has_speaker'
	});
});
