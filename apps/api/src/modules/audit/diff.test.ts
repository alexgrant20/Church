import { expect, test } from 'bun:test';
import { createdDiff, diffChanges } from './diff';

test('an undefined field in a partial update is omitted, while null clears the field', () => {
	expect(
		diffChanges({ name: 'Ada', email: 'old' }, { name: undefined, email: null })
	).toStrictEqual({
		email: { before: 'old', after: null }
	});
});

test('an update records only changed values, including a field cleared to null', () => {
	expect(diffChanges({ name: 'A', city: 'X' }, { name: 'B', city: 'X' })).toEqual({
		name: { before: 'A', after: 'B' }
	});
	expect(diffChanges({ email: 'staff@example.org' }, { email: null })).toEqual({
		email: { before: 'staff@example.org', after: null }
	});
});

test('dates are compared by their value', () => {
	const first = new Date('2026-12-01T00:00:00Z');
	const second = new Date('2026-12-02T00:00:00Z');
	expect(diffChanges({ deletedAt: first }, { deletedAt: new Date(first) })).toEqual({});
	expect(diffChanges({ deletedAt: first }, { deletedAt: second })).toEqual({
		deletedAt: { before: first, after: second }
	});
});

test('create and update diffs omit bookkeeping timestamps and authentication secrets', () => {
	const privateFields = {
		createdAt: new Date(),
		updatedAt: new Date(),
		password: 'password',
		passwordHash: 'hash',
		codeHash: 'hash',
		challengeHash: 'hash',
		otpCode: '123456',
		sessionToken: 'token',
		challengeToken: 'token'
	};
	expect(diffChanges({ name: 'A' }, { ...privateFields, name: 'B' })).toEqual({
		name: { before: 'A', after: 'B' }
	});
	expect(createdDiff({ ...privateFields, name: 'Central', code: 'JKT' })).toEqual({
		name: { after: 'Central' },
		code: { after: 'JKT' }
	});
});

test('identity number changes are recorded without their values', () => {
	expect(diffChanges({ identityNumber: '1' }, { identityNumber: '2', phone: '+62811' })).toEqual({
		identityNumber: { changed: true },
		phone: { before: undefined, after: '+62811' }
	});
	expect(diffChanges({ identityType: 'nik' }, { identityType: 'passport' })).toEqual({
		identityNumber: { changed: true }
	});
	expect(createdDiff({ identityType: 'nik', identityNumber: '3174010101010001' })).toEqual({
		identityNumber: { changed: true }
	});
});
