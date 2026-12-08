import { daysAgo, nik, seedHousehold } from '../person/test-fixtures';
import type { Actor } from '../scope/actor';

const born = (age: number) => daysAgo(Math.round(age * 365.25) + 10);

// parent 40, spouse 43, child 10, teen 16, toddler 2 without a number.
export async function seedFamily(branchId: string) {
	const household = await seedHousehold(branchId, [
		{ fullName: 'Parent', birthDate: born(40), householdRelation: 'head', ...nik() },
		{ fullName: 'Spouse', birthDate: born(43), householdRelation: 'spouse', ...nik() },
		{ fullName: 'Child', birthDate: born(10), householdRelation: 'child', ...nik() },
		{ fullName: 'Teen', birthDate: born(16), householdRelation: 'child', ...nik() },
		{ fullName: 'Toddler', birthDate: born(2), householdRelation: 'child' }
	]);
	const byName = Object.fromEntries(household.people.map((p) => [p.fullName, p]));
	const as = (name: string): Actor => ({ personId: byName[name].id, roles: [] });
	return { householdId: household.id, byName, as };
}
