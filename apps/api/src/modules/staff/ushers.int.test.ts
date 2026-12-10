import { beforeEach, expect, test } from 'bun:test';
import { resetDb } from '../../db/test-setup';
import { otherBranch, request, seedHousehold, signIn } from '../person/test-fixtures';

beforeEach(resetDb);

test('branch admins manage ushers only at their own branch', async () => {
	const { branchId, cookie } = await signIn();
	const other = await otherBranch();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const grant = { personId: person.id, email: 'usher@example.com', role: 'usher', branchId };
	expect((await request('POST', 'staff', cookie, { ...grant, role: 'pastor' })).status).toBe(403);
	expect((await request('POST', 'staff', cookie, { ...grant, branchId: other })).status).toBe(404);
	const response = await request('POST', 'staff', cookie, grant);
	expect(response.status).toBe(200);
	const { id } = await response.json();
	const list = await request('GET', 'ushers?branchId=' + branchId, cookie);
	expect(list.status).toBe(200);
	expect(await list.json()).toMatchObject({
		items: [{ roleId: id, personId: person.id }],
		nextCursor: null
	});
	expect((await request('GET', 'ushers?branchId=' + other, cookie)).status).toBe(404);
	expect(
		(await (await request('GET', 'ushers?branchId=' + branchId, cookie)).json()).items[0].email
	).toBe('usher@example.com');
	expect((await request('DELETE', 'staff/roles/' + id, cookie)).status).toBe(200);
	expect(await (await request('GET', 'ushers?branchId=' + branchId, cookie)).json()).toEqual({
		items: [],
		nextCursor: null
	});
});
