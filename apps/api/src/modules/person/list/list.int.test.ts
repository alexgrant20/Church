import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { roleAssignments } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { otherBranch, request, seedHousehold, signIn } from '../test-fixtures';

beforeEach(resetDb);

test('name and nickname search matches literal punctuation, ignoring case', async () => {
	const { cookie, branchId } = await signIn();
	await seedHousehold(branchId, [
		{ fullName: 'A%BC' },
		{ nickname: 'a_bc' },
		{ fullName: "O'Brien" },
		{ nickname: 'a\\bc' },
		{ fullName: 'A%BC', deletedAt: new Date() }
	]);
	for (const [q, field, value] of [
		['%', 'fullName', 'A%BC'],
		['_', 'nickname', 'a_bc'],
		["'", 'fullName', "O'Brien"],
		['\\', 'nickname', 'a\\bc'],
		['a%b', 'fullName', 'A%BC']
	]) {
		const response = await request('GET', 'people?q=' + encodeURIComponent(q), cookie);
		expect(response.status).toBe(200);
		expect((await response.json()).items).toMatchObject([{ [field]: value }]);
	}
});

test('120 people page 50/50/20 with stable ordering across duplicate and Unicode names', async () => {
	const { cookie, branchId } = await signIn();
	const household = await seedHousehold(
		branchId,
		Array.from({ length: 120 }, () => ({ fullName: 'Chloé Park' }))
	);
	const ids = household.people.map((row) => row.id).sort();
	let cursor: string | null = null;
	for (const [start, end] of [
		[0, 50],
		[50, 100],
		[100, 120]
	]) {
		const response = await request(
			'GET',
			'people?q=Park' + (cursor ? '&cursor=' + cursor : ''),
			cookie
		);
		expect(response.status).toBe(200);
		const page = await response.json();
		expect(page.items.map((row: { id: string }) => row.id)).toEqual(ids.slice(start, end));
		expect(Object.keys(page.items[0]).sort()).toEqual([
			'birthDate',
			'branchName',
			'city',
			'fullName',
			'householdRelation',
			'id',
			'memberId',
			'nickname',
			'sex'
		]);
		cursor = page.nextCursor;
		if (end < 120)
			expect(JSON.parse(Buffer.from(cursor!, 'base64url').toString())).toEqual([
				'Chloé Park',
				ids[end - 1]
			]);
	}
	expect(cursor).toBeNull();
});

test('malformed people cursors return 400, including malformed UUIDs in valid base64url', async () => {
	const { cookie, personId } = await signIn();
	const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
	for (const cursor of [
		'',
		'abc',
		encode(null),
		encode(['Alex', 'bad']),
		encode([12, personId]),
		encode(['Alex', personId, 1]),
		encode(['Alex', personId]) + '!'
	]) {
		const response = await request('GET', 'people?cursor=' + encodeURIComponent(cursor), cookie);
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({ fields: { cursor: 'error_invalid' } });
	}
});

test('global and branch-filtered pages include only accessible live people', async () => {
	const { cookie, personId } = await signIn();
	const branchId = await otherBranch();
	const {
		people: [other]
	} = await seedHousehold(branchId);
	const list = async (query = '') =>
		(await (await request('GET', 'people' + query, cookie)).json()).items;
	expect(await list()).toMatchObject([{ id: personId }]);
	expect(await list('?branchId=' + branchId)).toEqual([]);
	await db.insert(roleAssignments).values({ personId, role: 'superadmin' });
	expect(await list()).toMatchObject([{ id: other.id }, { id: personId }]);
	expect(await list('?branchId=' + branchId)).toMatchObject([{ id: other.id, branchName: 'East' }]);
});
