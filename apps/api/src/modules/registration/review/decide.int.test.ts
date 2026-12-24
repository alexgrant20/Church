import { beforeEach, expect, spyOn, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { accounts, auditLogs, emailOutbox, people, registrations } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { ConflictError } from '../../../errors';
import * as accountRepo from '../../account/repository';
import * as audit from '../../audit/record';
import * as outboxRepo from '../../outbox/repository';
import { daysAgo, seedHousehold, signIn } from '../../person/test-fixtures';
import { member, registrant, submitFamily } from '../test-fixtures';
import { approveRegistration, declineRegistration } from './decide-service';

beforeEach(resetDb);

const known = ({ fullName, birthDate, identityNumber }: ReturnType<typeof registrant>) => ({
	fullName,
	birthDate,
	identityNumber,
	identityType: 'nik' as const
});

test('approving a new family creates the household, people, accounts and notices', async () => {
	const { actor, branchId } = await signIn();
	const head = registrant();
	const { id } = await submitFamily(actor, branchId, [head, member({ email: 'spouse@mail.id' })]);
	const { householdId } = await approveRegistration(actor, id, { householdId: null });
	const added = await db.select().from(people).where(eq(people.householdId, householdId));
	expect(added).toHaveLength(2);
	expect(added.every((p) => /^GRII-\d{6,}$/.test(p.memberId))).toBe(true);
	expect(await db.$count(accounts)).toBe(3);
	const [row] = await db.select().from(registrations).where(eq(registrations.id, id));
	expect(row).toMatchObject({ status: 'approved', householdId, decidedByPersonId: actor.personId });
	const identity = row.payload.people[0].identity;
	const savedHead = added.find((person) => person.fullName === head.fullName)!;
	expect(identity).not.toBeNull();
	expect(savedHead.identityHash?.toString('hex')).toBe(identity!.hash);
	expect(savedHead.identityCipher?.toString('base64')).toBe(identity!.cipher);
	expect(savedHead.identityMasked).toBe(identity!.masked);
	const outbox = await db.select().from(emailOutbox);
	expect(outbox.map((m) => m.toEmail).sort()).toEqual(
		[row.contactEmail, row.contactEmail, 'spouse@mail.id'].sort()
	);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'registration.approved'))).toBe(1);
});

test('a failure after the people are written leaves nothing behind', async () => {
	const { actor, branchId } = await signIn();
	const { id } = await submitFamily(actor, branchId, [registrant()]);
	const before = await db.$count(people);
	const real = audit.recordAudit;
	using spy = spyOn(audit, 'recordAudit').mockImplementation(async (tx, entries) => {
		if (!Array.isArray(entries) && entries.action === 'registration.approved')
			throw new Error('boom');
		return real(tx, entries);
	});
	await expect(approveRegistration(actor, id, { householdId: null })).rejects.toThrow('boom');
	expect(spy).toHaveBeenCalled();
	expect(await db.$count(people)).toBe(before);
	expect(await db.$count(emailOutbox)).toBe(0);
	const [row] = await db.select().from(registrations).where(eq(registrations.id, id));
	expect(row.status).toBe('pending');
});

test('two approvals at once: one wins, one conflicts', async () => {
	const { actor, branchId } = await signIn();
	const { id } = await submitFamily(actor, branchId, [registrant()]);
	const results = await Promise.allSettled([
		approveRegistration(actor, id, { householdId: null }),
		approveRegistration(actor, id, { householdId: null })
	]);
	expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'household.created'))).toBe(1);
});

test('same family adds only the new people and leaves matched records untouched', async () => {
	const { actor, branchId } = await signIn();
	const head = registrant({ addressLine: 'New Street' });
	const stored = await seedHousehold(branchId, [{ ...known(head), householdRelation: 'head' }]);
	const baby = member({
		birthDate: daysAgo(30),
		householdRelation: 'child',
		identityType: null,
		identityNumber: null
	});
	const { id } = await submitFamily(actor, branchId, [head, baby]);
	await approveRegistration(actor, id, { householdId: stored.id });
	const rows = await db.select().from(people).where(eq(people.householdId, stored.id));
	expect(rows).toHaveLength(2);
	const kept = rows.find((p) => p.id === stored.people[0].id)!;
	expect(kept.updatedAt).toEqual(stored.people[0].updatedAt);
	expect(kept.fullName).toBe(stored.people[0].fullName);
});

test('approval succeeds without inserting people when all identities match the household', async () => {
	const { actor, branchId } = await signIn();
	const head = registrant();
	const stored = await seedHousehold(branchId, [{ ...known(head), householdRelation: 'head' }]);
	const { id } = await submitFamily(actor, branchId, [head]);
	expect(await approveRegistration(actor, id, { householdId: stored.id })).toEqual({
		householdId: stored.id
	});
	expect(await db.select().from(people).where(eq(people.householdId, stored.id))).toEqual(
		stored.people
	);
	const [row] = await db.select().from(registrations).where(eq(registrations.id, id));
	expect(row.status).toBe('approved');
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'registration.approved'))).toBe(1);
});

test('a number that went live after the detail was read stops the approval', async () => {
	const { actor, branchId } = await signIn();
	const head = registrant();
	const { id } = await submitFamily(actor, branchId, [head]);
	await seedHousehold(branchId, [{ identityType: 'nik', identityNumber: head.identityNumber }]);
	await expect(approveRegistration(actor, id, { householdId: null })).rejects.toMatchObject({
		code: 'error_registration_changed'
	});
	expect(await db.$count(auditLogs, eq(auditLogs.action, 'household.created'))).toBe(0);
});

test('a taken email is dropped on approval', async () => {
	const { actor, branchId } = await signIn();
	await seedHousehold(branchId, [{ email: 'taken@mail.id' }]);
	const { id } = await submitFamily(actor, branchId, [
		registrant(),
		member({ email: 'taken@mail.id' })
	]);
	const { householdId } = await approveRegistration(actor, id, { householdId: null });
	const added = await db.select().from(people).where(eq(people.householdId, householdId));
	expect(added.filter((p) => p.email === 'taken@mail.id')).toHaveLength(0);
});

test('declining needs a reason and mails it', async () => {
	const { actor, branchId } = await signIn();
	const { id } = await submitFamily(actor, branchId, [registrant()]);
	await expect(declineRegistration(actor, id, { reason: '  ' })).rejects.toMatchObject({
		issues: [expect.objectContaining({ message: 'error_required' })]
	});
	await declineRegistration(actor, id, { reason: 'Please register at your home branch.' });
	const [mail] = await db.select().from(emailOutbox);
	expect(mail.body).toContain('Please register at your home branch.');
	const [row] = await db.select().from(registrations).where(eq(registrations.id, id));
	expect(row).toMatchObject({
		status: 'declined',
		declineReason: 'Please register at your home branch.'
	});
	const logs = await db
		.select()
		.from(auditLogs)
		.where(and(eq(auditLogs.action, 'registration.declined'), eq(auditLogs.entityId, id)));
	expect(logs[0].diff).toMatchObject({
		declineReason: { after: 'Please register at your home branch.' }
	});
	await expect(declineRegistration(actor, id, { reason: 'again' })).rejects.toBeInstanceOf(
		ConflictError
	);
});

test('approval writes accounts and invites for the whole family at once', async () => {
	const { actor, branchId } = await signIn();
	const { id } = await submitFamily(actor, branchId, [
		registrant(),
		member({ email: 'one@mail.id' }),
		member({ email: 'two@mail.id' })
	]);
	using accountInserts = spyOn(accountRepo, 'insertAccount');
	using mailInserts = spyOn(outboxRepo, 'insertMail');
	await approveRegistration(actor, id, { householdId: null });
	expect(accountInserts).toHaveBeenCalledTimes(1);
	// One approval notice to the contact, one batch of invitations.
	expect(mailInserts).toHaveBeenCalledTimes(2);
	expect(await db.$count(accounts)).toBe(4);
	expect(await db.$count(emailOutbox)).toBe(4);
});

test('knowing an identity number is not enough to join the household', async () => {
	const { actor, branchId } = await signIn();
	const child = member({ householdRelation: 'head', fullName: 'Someone Else' });
	const stored = await seedHousehold(branchId, [
		{ ...known(child), fullName: 'Real Child', householdRelation: 'child' }
	]);
	const { id } = await submitFamily(actor, branchId, [
		registrant({ householdRelation: 'other' }),
		child
	]);
	await expect(approveRegistration(actor, id, { householdId: stored.id })).rejects.toMatchObject({
		code: 'error_registration_changed'
	});
	expect(await db.$count(people, eq(people.householdId, stored.id))).toBe(1);
	await db
		.update(people)
		.set({ fullName: 'Someone Else' })
		.where(eq(people.fullName, 'Real Child'));
	expect(await approveRegistration(actor, id, { householdId: stored.id })).toEqual({
		householdId: stored.id
	});
});

test('an approved family gets its emails and accounts in the language it registered in', async () => {
	const { actor, branchId } = await signIn();
	const { id } = await submitFamily(actor, branchId, [registrant()], 'en');
	const { householdId } = await approveRegistration(actor, id, { householdId: null });
	const mails = await db.select().from(emailOutbox);
	expect(mails.map(({ subject }) => subject).sort()).toEqual([
		'Set your password',
		'Your registration was approved'
	]);
	const [account] = await db
		.select({ locale: accounts.locale })
		.from(accounts)
		.innerJoin(people, eq(people.id, accounts.personId))
		.where(eq(people.householdId, householdId));
	expect(account.locale).toBe('en');
});

test('a declined family reads the reason on its own line, in Indonesian by default', async () => {
	const { actor, branchId } = await signIn();
	for (const locale of [undefined, 'en', 'zh-Hans'] as const) {
		const { id } = await submitFamily(actor, branchId, [registrant()], locale);
		await declineRegistration(actor, id, { reason: 'Data kurang' });
	}
	const mails = await db.select().from(emailOutbox).orderBy(emailOutbox.id);
	const indonesian = {
		subject: 'Pendaftaran Anda belum dapat disetujui',
		body: 'Pendaftaran Anda belum dapat disetujui.\nAlasan: Data kurang'
	};
	expect(mails).toMatchObject([
		indonesian,
		{
			subject: 'Your registration was not approved',
			body: 'Your registration was not approved.\nReason: Data kurang'
		},
		indonesian
	]);
});
