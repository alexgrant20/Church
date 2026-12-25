import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import {
	accounts,
	auditLogs,
	emailOutbox,
	notifications,
	people,
	registrations
} from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { ConflictError, ForbiddenError, TooManyRequestsError } from '../../errors';
import { daysAgo, signIn } from '../person/test-fixtures';
import { approveRegistration, declineRegistration } from '../registration/review/decide-service';
import { getRegistration, listRegistrations } from '../registration/review/service';
import { nextIp, registrant, submitFamily } from '../registration/test-fixtures';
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
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'registration.submitted'))).toBe(1);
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

test('the member who asked hears the decision in the app and by email', async () => {
	const { actor, branchId } = await signIn();
	const { as, byName, householdId } = await familyWithEmail(branchId);
	const personId = byName.Parent.id;
	await db.insert(accounts).values({ personId, locale: 'en' });
	const longName = 'N'.repeat(255);
	await requestAddition(as('Parent'), { ...newborn, fullName: longName }, nextIp());
	await requestAddition(as('Parent'), { ...newborn, fullName: 'Second' }, nextIp());
	const [first, second] = await db.select().from(registrations).orderBy(registrations.id);
	await approveRegistration(actor, first.id, { householdId });
	await declineRegistration(actor, second.id, { reason: 'Data kurang' });
	const { kind, data } = notifications;
	expect(
		await db
			.select({ personId: notifications.personId, kind, data })
			.from(notifications)
			.orderBy(notifications.id)
	).toEqual([
		{ personId, kind: 'addition_approved', data: { name: longName } },
		{ personId, kind: 'addition_declined', data: { name: 'Second', reason: 'Data kurang' } }
	]);
	const approved = 'Adding a family member was approved: ' + longName;
	expect(await db.select().from(emailOutbox).orderBy(emailOutbox.id)).toMatchObject([
		{ toEmail: 'parent@mail.id', subject: approved.slice(0, 255), body: approved },
		{
			toEmail: 'parent@mail.id',
			subject: 'Adding a family member was declined: Second',
			body: 'Adding a family member was declined: Second\nReason: Data kurang'
		}
	]);
});

test('a decision on a new household stays out of the app', async () => {
	const { actor, branchId } = await signIn();
	const approved = await submitFamily(actor, branchId, [registrant()]);
	const declined = await submitFamily(actor, branchId, [registrant()]);
	await approveRegistration(actor, approved.id, { householdId: null });
	await declineRegistration(actor, declined.id, { reason: 'Data kurang' });
	expect(await db.$count(notifications)).toBe(0);
	expect(await db.$count(emailOutbox)).toBe(3);
});
