import { expect, test } from 'bun:test';
import { decideApproval } from './flags';

const branchId = 'B';
const person = (
	matches: { householdId: string; branchId: string }[] = [],
	householdRelation = 'spouse'
) => ({
	householdRelation,
	matches
});
const decide = (people: ReturnType<typeof person>[], extra: object = {}) =>
	decideApproval({
		branchId,
		targetHouseholdId: null,
		people,
		householdsWithHead: new Set(),
		...extra
	});

test('no matches: approve into a new household', () => {
	expect(decide([person(), person()])).toEqual({ approvable: true, householdId: null });
});

test('every match in one household of this branch: same family', () => {
	const x = { householdId: 'X', branchId };
	expect(decide([person([x]), person([x]), person()])).toEqual({
		approvable: true,
		householdId: 'X'
	});
});

test('matches in two households cannot be approved', () => {
	const result = decide([
		person([{ householdId: 'X', branchId }]),
		person([{ householdId: 'Y', branchId }])
	]);
	expect(result).toEqual({ approvable: false, householdId: null, reason: 'matches_split' });
});

test('a match in another branch cannot be approved', () => {
	expect(decide([person([{ householdId: 'X', branchId: 'C' }])])).toEqual({
		approvable: false,
		householdId: null,
		reason: 'other_branch'
	});
});

test('a new head into a household that has one cannot be approved', () => {
	const x = { householdId: 'X', branchId };
	const result = decide([person([x]), person([], 'head')], { householdsWithHead: new Set(['X']) });
	expect(result).toEqual({ approvable: false, householdId: 'X', reason: 'head_conflict' });
});

test('an addition goes to its household, and a match elsewhere splits it', () => {
	expect(decide([person()], { targetHouseholdId: 'T' })).toEqual({
		approvable: true,
		householdId: 'T'
	});
	expect(
		decide([person([{ householdId: 'X', branchId }])], { targetHouseholdId: 'T' })
	).toMatchObject({
		approvable: false,
		reason: 'matches_split'
	});
});
