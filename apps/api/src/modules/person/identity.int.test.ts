import { beforeEach, expect, test } from 'bun:test';
import { resetDb } from '../../db/test-setup';
import { daysAgo, fields, otherBranch, request, seedHousehold, signIn } from './test-fixtures';

beforeEach(resetDb);

const household = (branchId: string, person: object) => ({
	branchId,
	people: [{ ...fields, householdRelation: 'head', ...person }]
});

test('a NIK live in another branch cannot be used, and the reply names nobody', async () => {
	const { cookie, branchId } = await signIn();
	await seedHousehold(await otherBranch(), [
		{ fullName: 'Hidden Person', identityType: 'nik', identityNumber: '3174010101010001' }
	]);
	const response = await request(
		'POST',
		'households',
		cookie,
		household(branchId, { identityType: 'nik', identityNumber: '3174 0101 0101 0001' })
	);
	expect(response.status).toBe(400);
	const body = await response.text();
	expect(JSON.parse(body)).toEqual({
		code: 'error_invalid',
		fields: { identityNumber: 'error_identity_unavailable' }
	});
	expect(body).not.toContain('Hidden');
	expect(body).not.toContain('East');
});

test('a baby needs no identity number and gets a Member ID', async () => {
	const { cookie, branchId } = await signIn();
	const response = await request(
		'POST',
		'households',
		cookie,
		household(branchId, { birthDate: daysAgo(90) })
	);
	expect(response.ok).toBe(true);
	const [baby] = (await response.json()).people;
	expect(baby.memberId).toMatch(/^GRII-\d{6,}$/);
});

test('a five-year-old needs an identity number on create', async () => {
	const { cookie, branchId } = await signIn();
	const response = await request(
		'POST',
		'households',
		cookie,
		household(branchId, { birthDate: daysAgo(5 * 366) })
	);
	expect(response.status).toBe(400);
	expect((await response.json()).fields).toEqual({ 'people.0.identityNumber': 'error_required' });
});

test('editing a toddler without a number does not ask for one', async () => {
	const { cookie, branchId } = await signIn();
	const {
		people: [toddler]
	} = await seedHousehold(branchId, [{ birthDate: daysAgo(2 * 366) }]);
	const response = await request('PATCH', 'people/' + toddler.id, cookie, {
		phone: '08123456789',
		updatedAt: toddler.updatedAt
	});
	expect(response.status).toBe(200);
});

test('an Indonesian city from another province is refused', async () => {
	const { cookie, branchId } = await signIn();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const response = await request('PATCH', 'people/' + person.id, cookie, {
		countryCode: 'ID',
		provinceCode: '31',
		cityCode: '32.73',
		updatedAt: person.updatedAt
	});
	expect(response.status).toBe(400);
	expect((await response.json()).fields).toEqual({ cityCode: 'error_invalid' });
});

test('an Indonesian city code that does not exist is a field error', async () => {
	const { cookie, branchId } = await signIn();
	const response = await request(
		'POST',
		'households',
		cookie,
		household(branchId, { birthDate: daysAgo(90), cityCode: '31.99' })
	);
	expect(response.status).toBe(400);
	expect((await response.json()).fields).toEqual({ cityCode: 'error_invalid' });
});

test('a move abroad saves a foreign address', async () => {
	const { cookie, branchId } = await signIn();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const response = await request('PATCH', 'people/' + person.id, cookie, {
		countryCode: 'SG',
		provinceCode: null,
		cityCode: null,
		cityName: 'Singapore',
		updatedAt: person.updatedAt
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		countryCode: 'SG',
		cityCode: null,
		cityName: 'Singapore'
	});
});

test('an identity change shows in history without its value', async () => {
	const { cookie, branchId } = await signIn();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const path = 'people/' + person.id;
	const saved = await request('PATCH', path, cookie, {
		identityType: 'passport',
		identityNumber: 'a1234567',
		updatedAt: person.updatedAt
	});
	expect(saved.status).toBe(200);
	expect(await saved.json()).toMatchObject({ identityMasked: '••••4567' });
	const history = await (await request('GET', path + '/history', cookie)).json();
	expect(history.items[0].diff).toEqual({ identityNumber: { changed: true } });
	expect(JSON.stringify(history)).not.toContain('A1234567');
});
