import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { registrations } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { NotFoundError } from '../../../errors';
import { daysAgo, otherBranch, seedHousehold, signIn } from '../../person/test-fixtures';
import type { Actor } from '../../scope/actor';
import { member, registrant, submitFamily } from '../test-fixtures';
import { getRegistration, listRegistrations } from './service';

beforeEach(resetDb);

const superadmin = (actor: Actor): Actor => ({
	...actor,
	roles: [{ role: 'superadmin', branchId: null }]
});

test('a repeated stored hash is flagged before a registration can be approved', async () => {
	const { actor, branchId } = await signIn();
	const { id } = await submitFamily(actor, branchId, [registrant(), member()]);
	const [row] = await db.select().from(registrations).where(eq(registrations.id, id));
	const { people } = row.payload;
	people[1].identity = people[0].identity;
	await db.update(registrations).set({ payload: { people } }).where(eq(registrations.id, id));
	const detail = await getRegistration(actor, id);
	expect(detail.approvable).toBe(false);
	expect(detail.people[1].flags).toContainEqual({ type: 'duplicate_identity' });
});

test('the queue lists only branches in scope, oldest first, without identity numbers', async () => {
	const { actor, branchId } = await signIn();
	const east = await otherBranch();
	const first = await submitFamily(actor, branchId, [registrant()]);
	await submitFamily(superadmin(actor), east, [registrant()]);
	const second = await submitFamily(actor, branchId, [registrant(), member()]);
	const page = await listRegistrations(actor, {});
	expect(page.items.map((item) => item.id)).toEqual([first.id, second.id]);
	expect(page.items[1]).toMatchObject({
		kind: 'household',
		peopleCount: 2,
		registrantName: expect.any(String)
	});
	expect(JSON.stringify(page)).not.toContain('3175');
	expect(page.nextCursor).toBeNull();
	const limited = await listRegistrations(actor, { limit: 1 });
	expect(limited.nextCursor).toBe(first.id);
	expect((await listRegistrations(actor, { cursor: first.id })).items.map((i) => i.id)).toEqual([
		second.id
	]);
});

test('another branch’s registration is not found', async () => {
	const { actor } = await signIn();
	const east = await otherBranch();
	const { id } = await submitFamily(superadmin(actor), east, [registrant()]);
	await expect(getRegistration(actor, id)).rejects.toBeInstanceOf(NotFoundError);
});

test('the detail flags matches, other branches, taken emails and missing numbers', async () => {
	const { actor, branchId } = await signIn();
	const east = await otherBranch();
	const head = registrant();
	const traveller = member();
	const {
		people: [storedHead]
	} = await seedHousehold(branchId, [
		{
			fullName: 'Stored Head',
			identityType: 'nik',
			identityNumber: head.identityNumber,
			phone: '+62811'
		}
	]);
	await seedHousehold(east, [
		{ identityType: 'nik', identityNumber: traveller.identityNumber, email: 'taken@mail.id' }
	]);
	const baby = member({
		birthDate: daysAgo(60),
		householdRelation: 'child',
		identityType: null,
		identityNumber: null,
		email: 'taken@mail.id'
	});
	const { id } = await submitFamily(actor, branchId, [head, traveller, baby]);
	const detail = await getRegistration(actor, id);
	expect(detail).toMatchObject({ approvable: false, reason: 'other_branch' });
	const [mine, theirs, newborn] = detail.people;
	expect(mine.submitted.identityMasked).toBe('••••••••••••' + head.identityNumber.slice(-4));
	const json = JSON.stringify(detail);
	expect(json).not.toContain(head.identityNumber);
	expect(json).not.toMatch(/"(?:identityNumber|identityHash|identityCipher|cipher|hash)"/);
	expect(mine.flags).toEqual([
		expect.objectContaining({
			type: 'identity_match',
			personId: storedHead.id,
			fullName: 'Stored Head',
			memberId: expect.stringMatching(/^GRII-/)
		}),
		{ type: 'identity_mismatch' }
	]);
	expect(mine.stored).toMatchObject({
		phone: '+62811',
		identityMasked: expect.stringContaining('••')
	});
	expect(theirs.flags).toEqual([{ type: 'other_branch', branchName: 'East' }]);
	expect(theirs.stored).toBeUndefined();
	expect(newborn.flags).toEqual([{ type: 'email_in_use' }, { type: 'no_identity' }]);
});
