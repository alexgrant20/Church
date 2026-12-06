import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, branches, households, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import type { Actor } from '../scope/actor';
import { listHistory } from './history-repository';
import { recordAudit } from './record';

beforeEach(resetDb);

const entry = {
	actorPersonId: null,
	action: 'person.created',
	entityType: 'person',
	entityId: crypto.randomUUID(),
	branchId: null,
	diff: { fullName: { after: 'Alex West' } }
};

async function createBranch(code: string) {
	const [branch] = await db
		.insert(branches)
		.values({
			code,
			name: code,
			addressLine: 'Main Street',
			city: 'Jakarta',
			timezone: 'Asia/Jakarta'
		})
		.returning({ id: branches.id });
	return branch.id;
}

async function createStaff(branchId: string): Promise<Actor> {
	const [household] = await db.insert(households).values({}).returning({ id: households.id });
	const [person] = await db
		.insert(people)
		.values({
			fullName: 'Alex West',
			sex: 'male',
			birthDate: '1980-01-01',
			addressLine: 'Main Street',
			city: 'Jakarta',
			homeBranchId: branchId,
			householdId: household.id,
			householdRelation: 'head'
		})
		.returning({ id: people.id });
	return { personId: person.id, roles: [{ role: 'branch_admin', branchId }], ip: '127.0.0.1' };
}

test('rolling back a mutation also rolls back its audit row', async () => {
	await expect(
		db.transaction(async (tx) => {
			const [household] = await tx.insert(households).values({}).returning({ id: households.id });
			await recordAudit(tx, {
				...entry,
				entityType: 'household',
				entityId: household.id,
				action: 'household.created',
				diff: {}
			});
			throw new Error('cancel mutation');
		})
	).rejects.toThrow('cancel mutation');
	expect(await db.select({ id: auditLogs.id }).from(auditLogs)).toEqual([]);
	expect(await db.select({ id: households.id }).from(households)).toEqual([]);
});

test('history pages keep removed actor names and system entries in newest-ID order', async () => {
	const branchId = await createBranch('JKT');
	const actor = await createStaff(branchId);
	const person = { ...entry, branchId, entityId: actor.personId };
	const diff = { city: { before: 'Jakarta', after: 'Bandung' } };
	await db.transaction(async (tx) => {
		await recordAudit(tx, person);
		await recordAudit(tx, {
			...person,
			actorPersonId: actor.personId,
			action: 'person.updated',
			diff
		});
		await recordAudit(tx, { ...person, entityId: crypto.randomUUID() });
		await recordAudit(tx, { ...person, entityType: 'household' });
	});
	await db.update(people).set({ deletedAt: new Date() }).where(eq(people.id, actor.personId));
	const first = await listHistory(actor, 'person', actor.personId, null, 1);
	expect(first.items).toEqual([
		{
			id: expect.any(String),
			action: 'person.updated',
			diff,
			createdAt: expect.any(Date),
			actorName: 'Alex West'
		}
	]);
	expect(first.nextCursor).toBe(first.items[0].id);
	const second = await listHistory(actor, 'person', actor.personId, first.nextCursor, 1);
	expect(second.items).toMatchObject([
		{ action: 'person.created', diff: entry.diff, actorName: null }
	]);
	expect(second.items[0].id < first.items[0].id).toBe(true);
	expect(second.nextCursor).toBeNull();
});

test('branch scope filters history before pagination, including unassigned entries', async () => {
	const branchId = await createBranch('JKT');
	const otherBranchId = await createBranch('SBY');
	const actor = await createStaff(branchId);
	await db.transaction(async (tx) => {
		await recordAudit(tx, { ...entry, branchId });
		await recordAudit(tx, { ...entry, branchId: otherBranchId });
		await recordAudit(tx, entry);
	});
	const read = (viewer: Actor) => listHistory(viewer, entry.entityType, entry.entityId, null, 1);
	const page = await read(actor);
	expect(page.items).toHaveLength(1);
	expect(page.nextCursor).toBeNull();
	expect(await read({ ...actor, roles: [] })).toEqual({ items: [], nextCursor: null });
	const all = await read({ ...actor, roles: [{ role: 'superadmin', branchId: null }] });
	expect(all.nextCursor).toBe(all.items[0].id);
	expect(all.items[0].id > page.items[0].id).toBe(true);
});

test('history defaults to 50 entries and caps a page at 100', async () => {
	const branchId = await createBranch('JKT');
	const actor = await createStaff(branchId);
	await db.insert(auditLogs).values(Array.from({ length: 101 }, () => ({ ...entry, branchId })));
	const first = await listHistory(actor, entry.entityType, entry.entityId, null);
	expect(first.items).toHaveLength(50);
	const largest = await listHistory(actor, entry.entityType, entry.entityId, null, 200);
	expect(largest.items).toHaveLength(100);
	const last = await listHistory(actor, entry.entityType, entry.entityId, largest.nextCursor);
	expect(last.items).toHaveLength(1);
	expect(last.nextCursor).toBeNull();
});

test('authentication secrets are excluded even from a caller-supplied audit diff', async () => {
	await db.transaction((tx) =>
		recordAudit(tx, {
			...entry,
			action: 'auth.login',
			entityType: 'account',
			diff: {
				passwordHash: { after: 'hash' },
				code: { after: '123456' },
				sessionToken: { after: 'token' }
			}
		})
	);
	const [stored] = await db.select({ diff: auditLogs.diff }).from(auditLogs);
	expect(stored.diff).toEqual({});
});
