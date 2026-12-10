import { beforeEach, expect, test } from 'bun:test';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, people } from '../../db/schema';
import { resetDb } from '../../db/test-setup';
import { ConflictError, ForbiddenError, TooManyRequestsError, ValidationError } from '../../errors';
import { nik, seedHousehold, signIn } from '../person/test-fixtures';
import { nextIp } from '../registration/test-fixtures';
import { updateMyPerson } from './edit-service';
import { seedFamily } from './test-fixtures';

beforeEach(resetDb);

const edit = (actor: Parameters<typeof updateMyPerson>[0], id: string, input: object) =>
	updateMyPerson(actor, id, input, nextIp());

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
	const saved = await edit(as('Parent'), child.id, {
		phone: '081234567890',
		updatedAt: version(child)
	});
	expect(saved).toMatchObject({ phone: '+6281234567890' });
	expect(saved).not.toHaveProperty('identityNumber');
	const [log] = await audits(child.id);
	expect(log.actorPersonId).toBe(byName.Parent.id);
});

test('a child cannot edit a parent', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	await expect(
		edit(as('Child'), byName.Parent.id, {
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
		edit(as('Parent'), parent.id, { birthDate: '1990-01-01', updatedAt: version(parent) })
	).rejects.toMatchObject({
		issues: [expect.objectContaining({ keys: ['birthDate'], message: 'error_invalid' })]
	});
	await expect(
		edit(as('Parent'), parent.id, {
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
	const saved = await edit(as('Parent'), toddler.id, {
		identityType: 'nik',
		identityNumber: '3174888888888888',
		updatedAt: version(toddler)
	});
	expect(saved.identityMasked).toBe('••••••••••••8888');
	const [log] = await audits(toddler.id);
	expect(log.diff).toEqual({ identityNumber: { changed: true } });
});

test('a stale version conflicts', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const teen = byName.Teen;
	await db.update(people).set({ phone: '+6281111111111' }).where(eq(people.id, teen.id));
	await expect(
		edit(as('Teen'), teen.id, { phone: '081234567890', updatedAt: version(teen) })
	).rejects.toBeInstanceOf(ConflictError);
});

test('trying taken identity numbers counts toward the per-IP submit limit', async () => {
	const { branchId } = await signIn();
	const { as, byName } = await seedFamily(branchId);
	const taken = nik();
	await seedHousehold(branchId, [taken]);
	const ip = nextIp();
	const fill = () =>
		updateMyPerson(
			as('Parent'),
			byName.Toddler.id,
			{ ...taken, updatedAt: version(byName.Toddler) },
			ip
		);
	for (let i = 0; i < 5; i++) await expect(fill()).rejects.toBeInstanceOf(ValidationError);
	await expect(fill()).rejects.toBeInstanceOf(TooManyRequestsError);
});
