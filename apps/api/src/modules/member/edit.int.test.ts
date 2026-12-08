import { beforeEach, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { ConflictError, ForbiddenError } from '../../errors';
import { signIn } from '../person/test-fixtures';
import { updateMyPerson } from './edit-service';
import { seedFamily } from './test-fixtures';

beforeEach(resetDb);

const version = (p: { updatedAt: Date }) => p.updatedAt.toISOString();
const audits = (id: string) =>
	db
		.select()
		.from(auditLogs)
		.where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, 'person.updated')));

test('a parent edits a child; the audit names the parent', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const child = byName.Child;
	const saved = await updateMyPerson(as('Parent'), child.id, {
		phone: '081234567890',
		updatedAt: version(child)
	});
	expect(saved).toMatchObject({ phone: '+6281234567890', identityNumber: undefined });
	const [log] = await audits(child.id);
	expect(log.actorPersonId).toBe(byName.Parent.id);
});

test('a child cannot edit a parent', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	await expect(
		updateMyPerson(as('Child'), byName.Parent.id, {
			phone: '081234567890',
			updatedAt: version(byName.Parent)
		})
	).rejects.toBeInstanceOf(ForbiddenError);
});

test('locked fields are refused', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const parent = byName.Parent;
	await expect(
		updateMyPerson(as('Parent'), parent.id, { birthDate: '1990-01-01', updatedAt: version(parent) })
	).rejects.toMatchObject({
		issues: [expect.objectContaining({ keys: ['birthDate'], message: 'error_invalid' })]
	});
	await expect(
		updateMyPerson(as('Parent'), parent.id, {
			identityType: 'nik',
			identityNumber: '3174999999999999',
			updatedAt: version(parent)
		})
	).rejects.toMatchObject({ fields: { identityNumber: 'error_locked' } });
	expect(await audits(parent.id)).toHaveLength(0);
});

test('an empty number may be filled once', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const toddler = byName.Toddler;
	const saved = await updateMyPerson(as('Parent'), toddler.id, {
		identityType: 'nik',
		identityNumber: '3174888888888888',
		updatedAt: version(toddler)
	});
	expect(saved.identityMasked).toBe('3174••••••••8888');
	const [log] = await audits(toddler.id);
	expect(log.diff).toEqual({ identityNumber: { changed: true } });
});

test('a stale version conflicts', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const teen = byName.Teen;
	await db.update(people).set({ phone: '+6281111111111' }).where(eq(people.id, teen.id));
	await expect(
		updateMyPerson(as('Teen'), teen.id, { phone: '081234567890', updatedAt: version(teen) })
	).rejects.toBeInstanceOf(ConflictError);
});
