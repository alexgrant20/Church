import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../db/client';
import { loginRequests, registrations } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { findPerson } from '../person/repository';
import { request, seedHousehold } from '../person/test-fixtures';
import { registrant } from '../registration/test-fixtures';
import type { Actor } from './actor';
import { signInPastor } from './pastor-test-fixtures';

beforeEach(resetDb);

test('person lookup keeps read and write scopes independent of transactions', async () => {
	const { serving, pastor } = await signInPastor();
	const {
		people: [person]
	} = await seedHousehold(serving.id);
	const actor: Actor = { personId: pastor.id, roles: [{ role: 'pastor', branchId: serving.id }] };
	await db.transaction(async (tx) => {
		expect(await findPerson(actor, person.id, 'read', tx)).toMatchObject({ id: person.id });
	});
	expect(await findPerson(actor, person.id, 'write')).toBeUndefined();
});

async function expectEmptyPage(path: string, cookie: string) {
	const response = await request('GET', path, cookie);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({ items: [] });
}

test('a pastor cannot view or decide a serving branch registration', async () => {
	const { serving, cookie } = await signInPastor();
	const [row] = await db
		.insert(registrations)
		.values({
			branchId: serving.id,
			kind: 'household',
			payload: { people: [registrant({ email: 'family@example.com' })] },
			contactEmail: 'family@example.com'
		})
		.returning({ id: registrations.id });
	const path = 'registrations/' + row.id;
	await expectEmptyPage('registrations', cookie);
	for (const response of [
		await request('GET', path, cookie),
		await request('POST', path + '/approve', cookie, { householdId: null }),
		await request('POST', path + '/decline', cookie, { reason: 'Applicant withdrew' })
	])
		expect(response.status).toBe(404);
});

test('a pastor cannot view or decide a serving branch login request', async () => {
	const { serving, cookie } = await signInPastor();
	const {
		people: [person]
	} = await seedHousehold(serving.id);
	const [row] = await db
		.insert(loginRequests)
		.values({ personId: person.id, branchId: serving.id, email: 'request@example.com' })
		.returning({ id: loginRequests.id });
	const path = 'login-requests/' + row.id;
	await expectEmptyPage('login-requests', cookie);
	expect((await request('POST', path + '/approve', cookie)).status).toBe(404);
	expect(
		(await request('POST', path + '/decline', cookie, { reason: 'Applicant withdrew' })).status
	).toBe(404);
});

test('a pastor cannot view the staff list or manage roles', async () => {
	const { serving, pastor, role, cookie } = await signInPastor();
	expect((await request('GET', 'staff', cookie)).status).toBe(403);
	const granted = await request('POST', 'staff', cookie, {
		personId: pastor.id,
		role: 'branch_admin',
		branchId: serving.id,
		email: pastor.email
	});
	expect(granted.status).toBe(403);
	expect((await request('DELETE', 'staff/roles/' + role.id, cookie)).status).toBe(403);
});

test('a pastor cannot view staff branch data or manage branches and registration links', async () => {
	const { serving, cookie } = await signInPastor();
	const path = 'branches/' + serving.id;
	await expectEmptyPage('branches', cookie);
	for (const response of [
		await request('GET', path, cookie),
		await request('GET', path + '/registration-link', cookie),
		await request('POST', path + '/registration-link', cookie)
	])
		expect(response.status).toBe(404);
	const fields = {
		name: 'West',
		addressLine: 'Main Street',
		city: 'Jakarta',
		timezone: 'Asia/Jakarta'
	};
	expect((await request('POST', 'branches', cookie, { ...fields, code: 'WST' })).status).toBe(403);
	expect((await request('PATCH', path, cookie, { ...fields, updatedAt: new Date() })).status).toBe(
		403
	);
});
