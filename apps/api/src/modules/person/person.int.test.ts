import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { fields, newPerson, otherBranch, request, seedHousehold, signIn } from './test-fixtures';

beforeEach(resetDb);

test('every register endpoint requires a staff session', async () => {
	const id = crypto.randomUUID();
	const edits = { updatedAt: new Date().toISOString() };
	for (const response of [
		await request('GET', 'people'),
		await request('GET', 'people/' + id),
		await request('GET', 'people/' + id + '/history'),
		await request('PATCH', 'people/' + id, '', edits),
		await request('DELETE', 'people/' + id),
		await request('DELETE', 'households/' + id),
		await request('POST', 'households', '', { branchId: id, people: [newPerson()] }),
		await request('POST', 'households/' + id + '/people', '', newPerson())
	])
		expect(response.status).toBe(401);
});

test('another branch’s person and household are hidden on every endpoint', async () => {
	const { cookie } = await signIn();
	const branchId = await otherBranch();
	const household = await seedHousehold(branchId);
	const person = household.people[0];
	const path = 'people/' + person.id;
	for (const response of [
		await request('GET', path, cookie),
		await request('GET', path + '/history', cookie),
		await request('PATCH', path, cookie, {
			addressLine: 'North Street',
			updatedAt: person.updatedAt
		}),
		await request('DELETE', path, cookie),
		await request('DELETE', 'households/' + household.id, cookie),
		await request('POST', 'households/' + household.id + '/people', cookie, newPerson()),
		await request('POST', 'households', cookie, { branchId, people: [newPerson()] }),
		await request('GET', 'people/' + crypto.randomUUID() + '/history', cookie)
	]) {
		expect(response.status).toBe(404);
		expect(await response.json()).toEqual({ code: 'error_not_found' });
	}
	expect(await db.$count(auditLogs)).toBe(0);
});

test('malformed UUIDs in paths and history cursors produce field-level 400 responses', async () => {
	const { personId, cookie } = await signIn();
	for (const response of [
		await request('GET', 'people/abc', cookie),
		await request('GET', 'people/abc/history', cookie),
		await request('PATCH', 'people/abc', cookie, { updatedAt: new Date().toISOString() }),
		await request('DELETE', 'people/abc', cookie),
		await request('DELETE', 'households/abc', cookie),
		await request('POST', 'households/abc/people', cookie, newPerson())
	]) {
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ fields: { id: 'error_invalid' } });
	}
	const history = await request('GET', 'people/' + personId + '/history?cursor=abc', cookie);
	expect(history.status).toBe(400);
	expect(await history.json()).toMatchObject({ fields: { cursor: 'error_invalid' } });
});

test('details load live household members and batch their photos', async () => {
	const { actor, branchId } = await signIn();
	const {
		people: [person, relative]
	} = await seedHousehold(branchId, [{}, { fullName: 'Sam Stone' }, { deletedAt: new Date() }]);
	const { getPerson } = await import('./service');
	const queries: string[] = [];
	const original = db.$client.options.debug;
	db.$client.options.debug = (_, statement) => queries.push(statement);
	try {
		const detail = await getPerson(actor, person.id);
		expect(detail).toMatchObject({
			id: person.id,
			branchName: 'Central',
			householdId: person.householdId,
			photoUrl: null
		});
		expect(detail.householdMembers).toHaveLength(2);
		expect(detail.householdMembers).toContainEqual({
			id: relative.id,
			fullName: 'Sam Stone',
			birthDate: fields.birthDate,
			householdRelation: 'other',
			identityType: null,
			identityMasked: null,
			photoUrl: null
		});
		expect(queries).toHaveLength(3);
	} finally {
		db.$client.options.debug = original;
	}
});

test('concurrent edits save once, return 409 for the loser and audit only the changed field', async () => {
	const { branchId, cookie, personId } = await signIn();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const path = 'people/' + person.id;
	const edit = (addressLine: string) =>
		request('PATCH', path, cookie, { addressLine, updatedAt: person.updatedAt });
	const responses = await Promise.all([edit('North Street'), edit('South Street')]);
	expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
	expect(await responses.find((r) => !r.ok)!.json()).toEqual({ code: 'error_conflict' });
	const saved = await responses.find((r) => r.ok)!.json();
	const [stored] = await db.select().from(people).where(eq(people.id, person.id));
	expect(stored.addressLine).toBe(saved.addressLine);
	expect(stored.updatedAt.toISOString()).not.toBe(person.updatedAt.toISOString());
	const diff = { addressLine: { before: fields.addressLine, after: saved.addressLine } };
	const logs = await db.select().from(auditLogs);
	expect(logs).toHaveLength(1);
	expect(logs[0]).toMatchObject({
		action: 'person.updated',
		diff,
		actorPersonId: personId,
		entityId: person.id,
		branchId
	});
	const history = await (await request('GET', path + '/history', cookie)).json();
	expect(history).toMatchObject({
		items: [{ id: logs[0].id, diff, actorName: 'Budi' }],
		nextCursor: null
	});
	const older = await (await request('GET', path + '/history?cursor=' + logs[0].id, cookie)).json();
	expect(older).toEqual({ items: [], nextCursor: null });
});

test('an empty or unchanged PATCH preserves the version, and a stale no-op conflicts', async () => {
	const { branchId, cookie } = await signIn();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const edit = (body: unknown) => request('PATCH', 'people/' + person.id, cookie, body);
	for (const body of [
		{ updatedAt: person.updatedAt },
		{ addressLine: person.addressLine, updatedAt: person.updatedAt }
	]) {
		const response = await edit(body);
		expect(response.status).toBe(200);
		expect((await response.json()).updatedAt).toBe(person.updatedAt.toISOString());
	}
	expect((await edit({ updatedAt: new Date(0).toISOString() })).status).toBe(409);
	const [stored] = await db.select().from(people).where(eq(people.id, person.id));
	expect(stored.updatedAt).toEqual(person.updatedAt);
	expect(await db.$count(auditLogs)).toBe(0);
});
