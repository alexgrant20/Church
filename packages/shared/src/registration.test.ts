import { expect, test } from 'bun:test';
import { registrationInput } from './registration';

const adult = (n: number, extra: object = {}) => ({
	fullName: 'Person ' + n,
	sex: 'female',
	birthDate: '1985-01-01',
	addressLine: 'Main Street',
	provinceCode: '31',
	cityCode: '31.71',
	identityType: 'nik',
	identityNumber: '317401010101000' + n,
	householdRelation: 'spouse',
	isRegistrant: false,
	...extra
});

function issues(people: object[]) {
	const result = registrationInput.safeParse({ people });
	return result.success
		? {}
		: Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

const family = () => [adult(1, { householdRelation: 'head', isRegistrant: true }), adult(2)];

test('a family with one head and one registrant is accepted', () => {
	expect(issues(family())).toEqual({});
});

test('exactly one registrant', () => {
	expect(issues([adult(1, { householdRelation: 'head' }), adult(2)])).toEqual({
		people: 'error_one_registrant'
	});
	expect(issues([...family(), adult(3, { isRegistrant: true })])).toEqual({
		people: 'error_one_registrant'
	});
});

test('exactly one head, with the error under the extra head', () => {
	expect(issues([adult(1, { isRegistrant: true }), adult(2)])).toEqual({
		people: 'error_one_head'
	});
	expect(issues([...family(), adult(3, { householdRelation: 'head' })])).toEqual({
		'people.2.householdRelation': 'error_one_head'
	});
});

test('no identity number or email twice in one form', () => {
	const people = [...family(), adult(3, { identityNumber: '3174010101010001' })];
	expect(issues(people)).toEqual({ 'people.2.identityNumber': 'error_duplicate_in_form' });
	const emails = [
		adult(1, { householdRelation: 'head', isRegistrant: true, email: 'a@x.id' }),
		adult(2, { email: 'A@x.id' })
	];
	expect(issues(emails)).toEqual({ 'people.1.email': 'error_duplicate_in_form' });
});

test('person rules still apply inside a registration', () => {
	expect(
		issues([adult(1, { householdRelation: 'head', isRegistrant: true, identityNumber: null })])
	).toEqual({ 'people.0.identityNumber': 'error_required' });
});

test('at most 20 people', () => {
	const many = [
		family()[0],
		...Array.from({ length: 20 }, (_, i) =>
			adult(i + 2, { identityNumber: String(3174010101010100 + i) })
		)
	];
	expect(issues(many)).toEqual({ people: 'error_invalid' });
});
