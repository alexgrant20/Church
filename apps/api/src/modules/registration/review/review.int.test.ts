import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { people as peopleTable, registrations, roleAssignments } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { NotFoundError } from '../../../errors';
import { listLoginRequests, submitLoginRequest } from '../../login-request/service';
import {
	daysAgo,
	otherBranch,
	request,
	seedHousehold,
	signIn,
	callerAt
} from '../../person/test-fixtures';
import type { Actor } from '../../scope/actor';
import { member, nextIp, registrant, submitFamily, verifiedChallenge } from '../test-fixtures';
import { countPending, getRegistration, listRegistrations } from './service';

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

async function askLogin(branchId: string, email: string) {
	const {
		people: [person]
	} = await seedHousehold(branchId, [{ birthDate: '1970-05-06' }]);
	await submitLoginRequest(
		await verifiedChallenge(email, 'login_request'),
		{ memberId: person.memberId, birthDate: '1970-05-06' },
		callerAt(nextIp())
	);
	return person.id;
}

test('the count of waiting work equals the two lists for every role and branch', async () => {
	const { actor, branchId } = await signIn();
	const all = superadmin(actor);
	const pastor: Actor = { ...actor, roles: [{ role: 'pastor', branchId }] };
	const east = await otherBranch();
	const first = await submitFamily(all, branchId, [registrant()]);
	await submitFamily(all, branchId, [registrant()]);
	await submitFamily(all, east, [registrant()]);
	const decided = await submitFamily(all, branchId, [registrant()]);
	await db
		.update(registrations)
		.set({ status: 'declined' })
		.where(eq(registrations.id, decided.id));
	await db
		.update(registrations)
		.set({ deletedAt: new Date() })
		.where(eq(registrations.id, first.id));
	await askLogin(branchId, 'waiting@mail.id');
	const removed = await askLogin(branchId, 'removed@mail.id');
	const emailed = await askLogin(branchId, 'emailed@mail.id');
	await db.update(peopleTable).set({ deletedAt: new Date() }).where(eq(peopleTable.id, removed));
	await db.update(peopleTable).set({ email: 'own@mail.id' }).where(eq(peopleTable.id, emailed));

	for (const [who, query, registrationCount, loginRequestCount] of [
		[all, {}, 2, 1],
		[all, { branchId }, 1, 1],
		[all, { branchId: east }, 1, 0],
		[actor, {}, 1, 1],
		[actor, { branchId: east }, 0, 0],
		[pastor, {}, 0, 0]
	] as const) {
		const count = await countPending(who, query);
		expect(count).toEqual({ registrations: registrationCount, loginRequests: loginRequestCount });
		expect((await listRegistrations(who, query)).items).toHaveLength(count.registrations);
		expect((await listLoginRequests(who, query)).items).toHaveLength(count.loginRequests);
	}
});

test('only staff may ask how much is waiting', async () => {
	const { cookie, personId } = await signIn();
	const path = 'registrations/pending-count';
	const allowed = await request('GET', path, cookie);
	expect(allowed.status).toBe(200);
	expect(await allowed.json()).toEqual({ registrations: 0, loginRequests: 0 });
	expect((await request('GET', path + '?branchId=nope', cookie)).status).toBe(400);
	await db.delete(roleAssignments).where(eq(roleAssignments.personId, personId));
	expect((await request('GET', path, cookie)).status).toBe(403);
	expect((await request('GET', path)).status).toBe(401);
});
