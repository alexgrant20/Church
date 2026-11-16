import { describe, it, expect, beforeEach } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db/client';
import { auditLogs, systemSettings } from '$lib/server/db/schema';
import { runWithContext, type RoleAssignment } from '$lib/server/context';
import { resetDb } from '$lib/server/db/test/reset';
import { makeBranch, makePerson } from '$lib/server/db/test/factories';
import { ForbiddenError, ValidationError } from '$lib/server/errors';
import { asStaff } from '$lib/server/modules/registration/test-support';
import { canEditSettings, getSetting, updateSetting } from './service';

const KEY = 'membership.family_tree_enabled';

const asPerson = <T>(personId: string, role: RoleAssignment['role'], fn: () => T) =>
	runWithContext(
		{
			personId,
			actingAsPersonId: null,
			ip: '127.0.0.1',
			roleAssignments: [{ role, branchId: null, groupId: null }]
		},
		fn
	);

const rows = () => db.select().from(systemSettings).where(eq(systemSettings.key, KEY));
const audits = () => db.select().from(auditLogs).where(eq(auditLogs.action, 'setting.changed'));

describe('settings', () => {
	beforeEach(resetDb);

	it('reads the default when no row exists', async () => {
		expect(await getSetting(KEY)).toBe(true);
	});

	it('reads a stored value', async () => {
		await db.insert(systemSettings).values({ key: KEY, value: false });
		expect(await getSetting(KEY)).toBe(false);
	});

	it('throws on a stored value of the wrong type', async () => {
		await db.insert(systemSettings).values({ key: KEY, value: 'no' });
		await expect(getSetting(KEY)).rejects.toThrow();
	});

	it('lets a superadmin switch the tree off, audited', async () => {
		const admin = await makePerson();
		await asPerson(admin.id, 'superadmin', () => updateSetting({ key: KEY, value: 'false' }));
		const [row] = await rows();
		expect(row.value).toBe(false);
		expect(row.updatedByPersonId).toBe(admin.id);
		const [audit] = await audits();
		expect(audit).toMatchObject({
			entityType: 'system_setting',
			entityId: row.id,
			branchId: null,
			actorPersonId: admin.id,
			diff: { value: { before: true, after: false } }
		});
	});

	it('writes nothing when the value is unchanged', async () => {
		await asStaff('superadmin', null, () => updateSetting({ key: KEY, value: 'true' }));
		expect(await rows()).toHaveLength(0);
		expect(await audits()).toHaveLength(0);
	});

	it('refuses a branch admin', async () => {
		const branch = await makeBranch();
		await expect(
			asStaff('branch_admin', branch.id, () => updateSetting({ key: KEY, value: 'false' }))
		).rejects.toBeInstanceOf(ForbiddenError);
		expect(await rows()).toHaveLength(0);
		expect(await audits()).toHaveLength(0);
	});

	it('refuses an unknown key or a non-boolean value', async () => {
		for (const input of [
			{ key: 'nope', value: 'true' },
			{ key: KEY, value: 'maybe' }
		]) {
			await expect(asStaff('superadmin', null, () => updateSetting(input))).rejects.toBeInstanceOf(
				ValidationError
			);
		}
		expect(await audits()).toHaveLength(0);
	});

	it('lets only a superadmin edit settings', async () => {
		const branch = await makeBranch();
		expect(asStaff('superadmin', null, canEditSettings)).toBe(true);
		expect(asStaff('branch_admin', branch.id, canEditSettings)).toBe(false);
		expect(asStaff('pastor', branch.id, canEditSettings)).toBe(false);
	});
});
