import { expect, test } from 'bun:test';
import { z } from 'zod';
import { ageOn, identityFields, isBaby, maskIdentity, refineIdentity } from './identity';

const schema = (required: boolean) =>
	z
		.object({ ...identityFields, birthDate: z.string() })
		.superRefine((value, ctx) => refineIdentity(value, ctx, { required }));

function issues(input: object, required = true) {
	const result = schema(required).safeParse({ birthDate: '1980-01-01', ...input });
	return result.success
		? {}
		: Object.fromEntries(result.error.issues.map((i) => [i.path[0], i.message]));
}

test('a NIK typed with spaces is stored without them', () => {
	const value = schema(true).parse({
		birthDate: '1980-01-01',
		identityType: 'nik',
		identityNumber: '3174 0101 0101 0001'
	});
	expect(value.identityNumber).toBe('3174010101010001');
});

test('a NIK must have 16 digits', () => {
	expect(issues({ identityType: 'nik', identityNumber: '317401010101000' })).toEqual({
		identityNumber: 'error_invalid'
	});
});

test('a passport number is trimmed and upper-cased', () => {
	const value = schema(true).parse({
		birthDate: '1980-01-01',
		identityType: 'passport',
		identityNumber: ' a1b2c3 '
	});
	expect(value.identityNumber).toBe('A1B2C3');
});

test('a number without a type is refused', () => {
	expect(issues({ identityNumber: '3174010101010001' })).toEqual({
		identityType: 'error_required'
	});
});

test('an identity number is required from the first birthday', () => {
	const twoYearsAgo = `${new Date().getFullYear() - 2}-01-01`;
	expect(issues({ birthDate: twoYearsAgo })).toEqual({ identityNumber: 'error_required' });
	expect(issues({ birthDate: twoYearsAgo }, false)).toEqual({});
});

test('a baby needs no identity number', () => {
	const threeMonthsAgo = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
	expect(issues({ birthDate: threeMonthsAgo })).toEqual({});
});

test('a baby is under one year old', () => {
	expect(isBaby('2025-12-08', '2026-12-08')).toBe(false);
	expect(isBaby('2025-12-09', '2026-12-08')).toBe(true);
});

test('identity numbers are masked', () => {
	expect(maskIdentity('nik', '3174010101010001')).toBe('3174••••••••0001');
	expect(maskIdentity('passport', 'A1234567')).toBe('A1••••67');
});

test('age turns over on the birthday itself', () => {
	expect(ageOn('2009-12-08', '2026-12-08')).toBe(17);
	expect(ageOn('2009-12-09', '2026-12-08')).toBe(16);
	expect(ageOn('2008-02-29', '2026-02-28')).toBe(17);
	expect(ageOn('2008-02-29', '2026-03-01')).toBe(18);
});
