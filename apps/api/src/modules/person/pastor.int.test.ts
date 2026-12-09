import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, households, people, roleAssignments } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { recordAudit } from '../audit/record';
import { signInPastor } from '../scope/pastor-test-fixtures';
import { newPerson, request, seedHousehold } from './test-fixtures';

beforeEach(resetDb);

test('a pastor can list, search and read only the serving branch register and history', async () => {
	const { serving, home, pastor, cookie } = await signInPastor();
	const {
		id,
		people: [person, relative]
	} = await seedHousehold(serving.id, [{}, {}]);
	const {
		people: [neighbor]
	} = await seedHousehold(home.id);
	await db.transaction((tx) =>
		recordAudit(tx, {
			actorPersonId: person.id,
			branchId: serving.id,
			entityType: 'person',
			entityId: person.id,
			action: 'person.updated',
			diff: { fullName: { before: 'Alex', after: person.fullName } }
		})
	);
	for (const path of ['people', 'people?q=Alex']) {
		const page = await request('GET', path, cookie);
		expect(page.status).toBe(200);
		expect((await page.json()).items.map((row: { id: string }) => row.id)).toEqual([
			person.id,
			relative.id
		]);
	}
	const detail = await request('GET', 'people/' + person.id, cookie);
	expect(detail.status).toBe(200);
	expect(await detail.json()).toMatchObject({
		householdId: id,
		householdMembers: [{ id: person.id }, { id: relative.id }]
	});
	for (const id of [neighbor.id, pastor.id]) {
		expect((await request('GET', 'people/' + id, cookie)).status).toBe(404);
	}
	const history = await request('GET', 'people/' + person.id + '/history', cookie);
	expect(history.status).toBe(200);
	expect(await history.json()).toMatchObject({ items: [{ action: 'person.updated' }] });
});

test('register writes by a pastor return 404 without changing rows or audit history', async () => {
	const { serving, cookie } = await signInPastor();
	const {
		id,
		people: [person]
	} = await seedHousehold(serving.id);
	const before = [await db.$count(people), await db.$count(households), await db.$count(auditLogs)];
	const path = 'people/' + person.id;
	for (const response of [
		await request('PATCH', path, cookie, { fullName: 'Changed', updatedAt: person.updatedAt }),
		await request('DELETE', path, cookie),
		await request('DELETE', 'households/' + id, cookie),
		await request('POST', 'households', cookie, { branchId: serving.id, people: [newPerson()] }),
		await request('POST', 'households/' + id + '/people', cookie, newPerson())
	]) {
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ code: 'error_not_found' });
	}
	const [stored] = await db.select().from(people).where(eq(people.id, person.id));
	expect(stored).toMatchObject({ updatedAt: person.updatedAt, deletedAt: null });
	expect([
		await db.$count(people),
		await db.$count(households),
		await db.$count(auditLogs)
	]).toEqual(before);
});

test('a pastor with a branch admin role reads both branches but writes only in the admin branch', async () => {
	const { serving, home, pastor, cookie } = await signInPastor();
	const {
		people: [person]
	} = await seedHousehold(serving.id);
	await db
		.insert(roleAssignments)
		.values({ personId: pastor.id, role: 'branch_admin', branchId: home.id });
	const page = await request('GET', 'people', cookie);
	expect(page.status).toBe(200);
	expect(await page.json()).toMatchObject({ items: [{ id: person.id }, { id: pastor.id }] });
	const patch = (target: typeof pastor) =>
		request('PATCH', 'people/' + target.id, cookie, {
			fullName: 'Changed',
			updatedAt: target.updatedAt
		});
	expect((await patch(person)).status).toBe(404);
	expect((await patch(pastor)).status).toBe(200);
});
