import { expect, test } from 'bun:test';
import { ageOn, canEditPerson, todayIn } from './access';

const today = '2026-12-08';
const born = (age: number) => `${2026 - age}-06-01`;
const at = (id: string, age: number, householdId = 'h1') => ({
	id,
	birthDate: born(age),
	householdId
});
const actor = (age: number, householdId = 'h1') => ({
	personId: 'me',
	birthDate: born(age),
	householdId
});

test('age turns over on the birthday itself', () => {
	expect(ageOn('2009-12-08', today)).toBe(17);
	expect(ageOn('2009-12-09', today)).toBe(16);
	expect(ageOn('2008-02-29', '2026-02-28')).toBe(17);
});

test('the editing rule', () => {
	expect(canEditPerson(actor(40), at('me', 40), today)).toBe(true);
	expect(canEditPerson(actor(40), at('child', 10), today)).toBe(true);
	expect(canEditPerson(actor(10), at('parent', 40), today)).toBe(false);
	expect(canEditPerson(actor(40), at('spouse', 43), today)).toBe(false);
	expect(canEditPerson(actor(17), at('sibling', 16), today)).toBe(true);
	expect(canEditPerson(actor(16), at('sibling', 10), today)).toBe(false);
	expect(canEditPerson(actor(40), at('child', 10, 'h2'), today)).toBe(false);
});

test('today is read in the branch time zone', () => {
	const lateUtc = new Date('2026-12-08T20:00:00Z');
	expect(todayIn('Asia/Jakarta', lateUtc)).toBe('2026-12-09');
	expect(todayIn('UTC', lateUtc)).toBe('2026-12-08');
});
