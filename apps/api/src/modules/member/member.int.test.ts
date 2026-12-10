import { beforeEach, expect, test } from 'bun:test';
import { resetDb } from '../../db/test-setup';
import { NotFoundError } from '../../errors';
import { seedHousehold, signIn } from '../person/test-fixtures';
import { getMyHousehold, getMyPerson } from './household-service';
import { seedFamily } from './test-fixtures';

beforeEach(resetDb);

test('a member sees their household with what they may edit', async () => {
	const { branchId } = await signIn();
	const { as, householdId } = await seedFamily(branchId);
	const view = await getMyHousehold(as('Parent'));
	expect(view.householdId).toBe(householdId);
	const byName = Object.fromEntries(view.people.map((p) => [p.fullName, p]));
	expect(Object.keys(byName).sort()).toEqual(['Child', 'Parent', 'Spouse', 'Teen', 'Toddler']);
	expect([byName.Parent.canEdit, byName.Child.canEdit, byName.Spouse.canEdit]).toEqual([
		true,
		true,
		false
	]);
	expect(byName.Toddler.missingIdentity).toBe(true);
	expect(byName.Parent.identityMasked).toMatch(/^•{12}\d{4}$/);
	expect(byName.Parent.memberId).toMatch(/^GRII-/);
	const teen = await getMyHousehold(as('Teen'));
	expect(teen.people.filter((p) => p.canEdit).map((p) => p.fullName)).toEqual(['Teen']);
});

test('the household roster pages independently of the signed-in profile', async () => {
	const { branchId } = await signIn();
	const { as, householdId, byName } = await seedFamily(branchId);
	const actor = as('Parent');
	const first = await getMyHousehold(actor, { limit: 2 });
	expect(first).toMatchObject({
		householdId,
		profile: { id: byName.Parent.id, fullName: 'Parent', photoUrl: null }
	});
	expect(first.people).toHaveLength(2);
	expect(first.nextCursor).not.toBeNull();
	const next = await getMyHousehold(actor, { limit: 2, cursor: first.nextCursor });
	expect(next.profile).toEqual(first.profile);
	expect(next.people).toHaveLength(2);
	const last = await getMyHousehold(actor, { limit: 2, cursor: next.nextCursor });
	expect(last.nextCursor).toBeNull();
	expect(
		new Set([...first.people, ...next.people, ...last.people].map((item) => item.id)).size
	).toBe(5);
});

test('staff opening /me see their own household only', async () => {
	const { actor, branchId } = await signIn();
	await seedFamily(branchId);
	const view = await getMyHousehold(actor);
	expect(view.people.map((p) => p.fullName)).toEqual(['Budi']);
});

test('a person outside the household is not found', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const other = await seedHousehold(branchId);
	await expect(getMyPerson(as('Parent'), other.people[0].id)).rejects.toBeInstanceOf(NotFoundError);
	const child = await getMyPerson(as('Parent'), byName.Child.id);
	expect(child).toMatchObject({ fullName: 'Child', canEdit: true });
	expect(child).not.toHaveProperty('identityNumber');
	expect(child.identityMasked).toMatch(/•/);
});
