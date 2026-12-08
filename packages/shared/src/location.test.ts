import { expect, test } from 'bun:test';
import { z } from 'zod';
import { countryCodes, locationFields, refineLocation } from './location';

const schema = z.object(locationFields).superRefine(refineLocation);

function issues(input: object) {
	const result = schema.safeParse(input);
	return result.success
		? {}
		: Object.fromEntries(result.error.issues.map((i) => [i.path[0], i.message]));
}

test('country codes are the ISO 3166-1 alpha-2 list', () => {
	expect(countryCodes).toHaveLength(249);
	expect(countryCodes).toContain('ID');
});

test('an unknown country is refused', () => {
	expect(issues({ countryCode: 'XX', cityName: 'Nowhere' })).toEqual({
		countryCode: 'error_invalid'
	});
});

test('an Indonesian address needs a province and a city', () => {
	expect(issues({ countryCode: 'ID', provinceCode: '31' })).toEqual({ cityCode: 'error_required' });
});

test('a city outside its province is refused', () => {
	expect(issues({ provinceCode: '31', cityCode: '32.73' })).toEqual({ cityCode: 'error_invalid' });
});

test('a foreign address uses names, not codes', () => {
	expect(
		issues({ countryCode: 'SG', provinceCode: '31', cityCode: '31.71', cityName: 'X' })
	).toEqual({
		provinceCode: 'error_invalid',
		cityCode: 'error_invalid'
	});
	expect(issues({ countryCode: 'SG' })).toEqual({ cityName: 'error_required' });
	expect(schema.parse({ countryCode: 'sg', cityName: ' Singapore ' })).toMatchObject({
		countryCode: 'SG',
		cityName: 'Singapore'
	});
});

test('the country defaults to Indonesia', () => {
	expect(schema.parse({ provinceCode: '31', cityCode: '31.71' }).countryCode).toBe('ID');
});
