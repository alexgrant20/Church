import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { people, registrations } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { ConflictError, ForbiddenError, TooManyRequestsError } from '../../errors';
import { daysAgo, signIn } from '../person/test-fixtures';
import { approveRegistration } from '../registration/review/decide-service';
import { getRegistration, listRegistrations } from '../registration/review/service';
import { nextIp } from '../registration/test-fixtures';
import { requestAddition } from './addition-service';
import { getMyHousehold } from './household-service';
import { seedFamily } from './test-fixtures';

beforeEach(resetDb);

const newborn = {
	fullName: 'Newborn',
	sex: 'female',
	birthDate: daysAgo(20),
	addressLine: 'Main Street',
	provinceCode: '31',
	cityCode: '31.71',
	householdRelation: 'child'
};

async function familyWithEmail(branchId: string) {
	const family = await seedFamily(branchId);
	await db
		.update(people)
		.set({ email: 'parent@mail.id' })
		.where(eq(people.id, family.byName.Parent.id));
	return family;
}

test('an adult adds a newborn; approval puts the baby in the household', async () => {
	const { actor, branchId } = await signIn();
	const { as, householdId } = await familyWithEmail(branchId);
	await requestAddition(as('Parent'), newborn, nextIp());
	const { items } = await listRegistrations(actor, {});
	expect(items).toMatchObject([{ kind: 'addition', registrantName: null, peopleCount: 1 }]);
	const [row] = await db.select().from(registrations);
	expect(row).toMatchObject({ targetHouseholdId: householdId, contactEmail: 'parent@mail.id' });
	const detail = await getRegistration(actor, row.id);
	expect(detail.householdId).toBe(householdId);
	await approveRegistration(actor, row.id, { householdId });
	const [baby] = await db.select().from(people).where(eq(people.fullName, 'Newborn'));
	expect(baby).toMatchObject({ householdId, memberId: expect.stringMatching(/^GRII-/) });
});

test('members under 17 cannot add people', async () => {
	const { branchId } = await signIn();
	const { as } = await familyWithEmail(branchId);
	await expect(requestAddition(as('Teen'), newborn, nextIp())).rejects.toBeInstanceOf(
		ForbiddenError
	);
});

test('a second head in an addition cannot be approved', async () => {
	const { actor, branchId } = await signIn();
	const { as, householdId } = await familyWithEmail(branchId);
	await requestAddition(
		as('Parent'),
		{
			...newborn,
			birthDate: daysAgo(20),
			householdRelation: 'head'
		},
		nextIp()
	);
	const [row] = await db.select().from(registrations);
	expect((await getRegistration(actor, row.id)).reason).toBe('head_conflict');
	await expect(approveRegistration(actor, row.id, { householdId })).rejects.toBeInstanceOf(
		ConflictError
	);
});

test('only adults with an email are offered to add a person', async () => {
	const { branchId } = await signIn();
	const { as } = await familyWithEmail(branchId);
	expect((await getMyHousehold(as('Parent'))).canAdd).toBe(true);
	expect((await getMyHousehold(as('Spouse'))).canAdd).toBe(false);
	expect((await getMyHousehold(as('Teen'))).canAdd).toBe(false);
});

test('an addition never carries an email nobody proved', async () => {
	const { branchId } = await signIn();
	const { as } = await familyWithEmail(branchId);
	await requestAddition(as('Parent'), { ...newborn, email: 'someone@mail.id' }, nextIp());
	const [row] = await db.select().from(registrations);
	expect(row.payload.people[0].email ?? null).toBeNull();
});

test('an addition stores a sealed identity and review shows only the last four characters', async () => {
	const { actor, branchId } = await signIn();
	const { as } = await familyWithEmail(branchId);
	await requestAddition(
		as('Parent'),
		{
			...newborn,
			birthDate: '2010-01-01',
			identityType: 'passport',
			identityNumber: 'a1234567'
		},
		nextIp()
	);
	const [row] = await db.select().from(registrations);
	expect(JSON.stringify(row.payload)).not.toContain('A1234567');
	const detail = await getRegistration(actor, row.id);
	expect(detail.people[0].submitted.identityMasked).toBe('••••4567');
});

test('additions count toward the per-IP submit limit', async () => {
	const { branchId } = await signIn();
	const { as } = await familyWithEmail(branchId);
	const ip = nextIp();
	for (let i = 0; i < 5; i++) await requestAddition(as('Parent'), newborn, ip);
	await expect(requestAddition(as('Parent'), newborn, ip)).rejects.toBeInstanceOf(
		TooManyRequestsError
	);
});
