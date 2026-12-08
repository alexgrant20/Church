import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { auditLogs, households, people, roleAssignments } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { fields, newPerson, otherBranch, request, seedHousehold, signIn } from '../test-fixtures';

beforeEach(resetDb);

test('creating and extending a household inherits its branch and audits every creation', async () => {
	const { personId, branchId, cookie } = await signIn();
	const created = await request('POST', 'households', cookie, {
		branchId,
		people: [
			{ ...newPerson(), phone: '08123456789', householdRelation: 'head' },
			{ ...newPerson(), fullName: 'Taylor' }
		]
	});
	expect(created.ok).toBe(true);
	const household = await created.json();
	expect(household.people).toHaveLength(2);
	expect(household.people[0]).toMatchObject({
		fullName: fields.fullName,
		phone: '+628123456789',
		householdId: household.id,
		homeBranchId: branchId
	});
	const added = await request('POST', 'households/' + household.id + '/people', cookie, {
		...newPerson(),
		fullName: 'Sam',
		homeBranchId: await otherBranch()
	});
	expect(added.ok).toBe(true);
	const person = await added.json();
	expect(person).toMatchObject({ householdId: household.id, homeBranchId: branchId });
	const logs = await db.select().from(auditLogs);
	expect(logs).toHaveLength(4);
	expect(logs.every((row) => row.branchId === branchId && row.actorPersonId === personId)).toBe(
		true
	);
	expect(logs).toContainEqual(
		expect.objectContaining({ action: 'household.created', entityId: household.id })
	);
	for (const row of [...household.people, person]) {
		expect(logs).toContainEqual(
			expect.objectContaining({
				action: 'person.created',
				entityId: row.id,
				diff: expect.objectContaining({ fullName: { after: row.fullName } })
			})
		);
	}
});

test('a second head on create, add or edit returns a field error and rolls back', async () => {
	const { cookie, branchId } = await signIn();
	const {
		id,
		people: [, other]
	} = await seedHousehold(branchId, [{ householdRelation: 'head' }, {}]);
	const head = () => ({ ...newPerson(), householdRelation: 'head' });
	for (const response of [
		await request('POST', 'households', cookie, { branchId, people: [head(), head()] }),
		await request('POST', 'households/' + id + '/people', cookie, head()),
		await request('PATCH', 'people/' + other.id, cookie, {
			householdRelation: 'head',
			updatedAt: other.updatedAt
		})
	]) {
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({
			code: 'error_invalid',
			fields: { householdRelation: 'error_head_exists' }
		});
	}
	expect(await db.$count(households)).toBe(2);
	expect(await db.$count(people)).toBe(3);
	expect(await db.$count(auditLogs)).toBe(0);
});

test('concurrent head additions create and audit exactly one head', async () => {
	const { cookie, branchId } = await signIn();
	const { id } = await seedHousehold(branchId);
	const addHead = (fullName: string) =>
		request('POST', 'households/' + id + '/people', cookie, {
			...newPerson(),
			fullName,
			householdRelation: 'head'
		});
	const responses = await Promise.all([addHead('Alex'), addHead('Sam')]);
	expect(responses.map((r) => r.status).sort()).toEqual([200, 400]);
	expect(await responses.find((r) => r.status === 400)!.json()).toEqual({
		code: 'error_invalid',
		fields: { householdRelation: 'error_head_exists' }
	});
	expect(await db.$count(people, eq(people.householdId, id))).toBe(2);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'person.created'))).toBe(1);
});

test('removing a household soft deletes and audits only its live members and the household', async () => {
	const { cookie, branchId, personId } = await signIn();
	const earlier = new Date('2020-01-01');
	const household = await seedHousehold(branchId, [{}, {}, { deletedAt: earlier }]);
	const response = await request('DELETE', 'households/' + household.id, cookie);
	expect(response.ok).toBe(true);
	const [stored] = await db.select().from(households).where(eq(households.id, household.id));
	expect(stored.deletedAt).toBeInstanceOf(Date);
	const members = await db
		.select()
		.from(people)
		.where(eq(people.householdId, household.id))
		.orderBy(people.id);
	expect(members.map((p) => p.deletedAt)).toEqual([stored.deletedAt, stored.deletedAt, earlier]);
	const logs = await db.select().from(auditLogs);
	expect(logs).toHaveLength(3);
	for (const row of [stored, ...members.slice(0, 2)]) {
		const type = row.id === stored.id ? 'household' : 'person';
		expect(logs).toContainEqual(
			expect.objectContaining({
				entityId: row.id,
				entityType: type,
				action: type + '.removed',
				branchId,
				actorPersonId: personId,
				diff: { deletedAt: { before: null, after: stored.deletedAt!.toISOString() } }
			})
		);
	}
	expect((await request('GET', 'people/' + members[0].id, cookie)).status).toBe(404);
	expect(
		(await request('POST', 'households/' + household.id + '/people', cookie, newPerson())).status
	).toBe(404);
});

test('removing the last two people concurrently also removes the household once', async () => {
	const { cookie, branchId } = await signIn();
	const household = await seedHousehold(branchId, [{}, {}]);
	const responses = await Promise.all(
		household.people.map((person) => request('DELETE', 'people/' + person.id, cookie))
	);
	expect(responses.every((r) => r.ok)).toBe(true);
	const [stored] = await db.select().from(households).where(eq(households.id, household.id));
	expect(stored.deletedAt).toBeInstanceOf(Date);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'household.removed'))).toBe(1);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'person.removed'))).toBe(2);
});

test('a role in any branch protects its holder and the whole household from removal', async () => {
	const { branchId, cookie } = await signIn();
	const household = await seedHousehold(branchId, [{}, {}]);
	const personId = household.people[1].id;
	await db
		.insert(roleAssignments)
		.values({ personId, role: 'branch_admin', branchId: await otherBranch() });
	for (const path of ['people/' + personId, 'households/' + household.id]) {
		const response = await request('DELETE', path, cookie);
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ fields: { person: 'error_remove_staff_first' } });
	}
	expect(await db.$count(auditLogs)).toBe(0);
	await db
		.update(roleAssignments)
		.set({ deletedAt: new Date() })
		.where(eq(roleAssignments.personId, personId));
	expect((await request('DELETE', 'people/' + personId, cookie)).ok).toBe(true);
	const [stored] = await db.select().from(households).where(eq(households.id, household.id));
	expect(stored.deletedAt).toBeNull();
});
