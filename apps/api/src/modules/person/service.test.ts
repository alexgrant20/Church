import { expect, setSystemTime, test } from 'bun:test';
import { listQuery, personInput } from '@grii/shared';
import { ZodError } from 'zod';
import { ForbiddenError, NotFoundError } from '../../errors';
import type { Actor } from '../scope/actor';
import { addPerson, createHousehold } from './household/household-service';
import { removeHousehold, removePerson } from './household/removal-service';
import { getPerson, listPeople, personHistory, updatePerson } from './service';
import { fields, newPerson } from './test-fixtures';

const id = crypto.randomUUID();
const actor: Actor = { personId: id, roles: [{ role: 'branch_admin', branchId: id }] };

test('people search accepts at most 255 characters', () => {
	expect(listQuery.safeParse({ q: 'x'.repeat(255) }).success).toBe(true);
	const result = listQuery.safeParse({ q: 'x'.repeat(256) });
	expect(result.error?.issues).toMatchObject([{ path: ['q'], message: 'error_invalid' }]);
});

test('birth dates become valid at midnight in Jakarta', () => {
	const birthDate = '2026-01-01';
	try {
		setSystemTime(new Date('2025-12-31T16:59:59Z'));
		expect(personInput.safeParse({ ...fields, birthDate }).success).toBe(false);
		setSystemTime(new Date('2025-12-31T17:00:00Z'));
		expect(personInput.safeParse({ ...fields, birthDate }).success).toBe(true);
	} finally {
		setSystemTime();
	}
});

test('the shared list schema rejects cursors with an invalid encoding or ordering key', () => {
	const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
	for (const cursor of ['abc', encode(['Alex', 'bad-id']), encode(['Alex', id]) + '=']) {
		expect(listQuery.safeParse({ cursor }).success).toBe(false);
	}
	expect(listQuery.safeParse({ cursor: encode(['Chloé Park', id]) }).success).toBe(true);
});

test('person input normalizes contact fields and accepts the earliest allowed birth date', () => {
	expect(
		personInput.parse({
			...newPerson(),
			phone: '081234567890',
			email: ' Alex@Example.COM ',
			birthDate: '1900-01-01'
		})
	).toMatchObject({ phone: '+6281234567890', email: 'alex@example.com', birthDate: '1900-01-01' });
});

test('editing validates the version and all supplied person fields', async () => {
	for (const invalid of [
		{ updatedAt: undefined },
		{ updatedAt: '2026-12-06T10:00:00.000001Z' },
		{ birthDate: '1899-12-31' },
		{ birthDate: '9999-12-31' },
		{ birthDate: '2001-02-29' },
		{ phone: '12345' },
		{ email: 'invalid' },
		{ fullName: '  ' },
		{ fullName: 'a'.repeat(256) },
		{ nickname: 'a'.repeat(101) },
		{ addressLine: 'a'.repeat(501) },
		{ countryCode: 'SG', cityName: 'a'.repeat(151) },
		{ identityType: 'nik', identityNumber: '123' },
		{ sex: '' },
		{ householdRelation: 'parent' }
	]) {
		await expect(
			updatePerson(actor, id, { updatedAt: new Date().toISOString(), ...invalid })
		).rejects.toBeInstanceOf(ZodError);
	}
});

test('household creation needs one to twenty people and a branch in scope', async () => {
	for (const people of [[], Array(21).fill(fields)]) {
		await expect(createHousehold(actor, { branchId: id, people })).rejects.toBeInstanceOf(ZodError);
	}
	await expect(
		createHousehold(actor, { branchId: crypto.randomUUID(), people: [newPerson()] })
	).rejects.toBeInstanceOf(NotFoundError);
});

test('services reject malformed identifiers and history cursors before querying', async () => {
	for (const call of [
		() => getPerson(actor, 'abc'),
		() => personHistory(actor, 'abc', null),
		() => personHistory(actor, id, 'abc'),
		() => updatePerson(actor, 'abc', { updatedAt: new Date().toISOString() }),
		() => removePerson(actor, 'abc'),
		() => addPerson(actor, 'abc', newPerson()),
		() => removeHousehold(actor, 'abc'),
		() => listPeople(actor, { branchId: 'abc' }),
		() => listPeople(actor, { limit: 0 })
	])
		await expect(call()).rejects.toBeInstanceOf(ZodError);
});

test('removing a person or a household requires a staff role', async () => {
	const viewer = { ...actor, roles: [] };
	await expect(removePerson(viewer, id)).rejects.toBeInstanceOf(ForbiddenError);
	await expect(removeHousehold(viewer, id)).rejects.toBeInstanceOf(ForbiddenError);
});
