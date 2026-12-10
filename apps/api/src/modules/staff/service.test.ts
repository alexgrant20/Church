import { expect, test } from 'bun:test';
import { ZodError } from 'zod';
import { ForbiddenError, NotFoundError } from '../../errors';
import type { Actor } from '../scope/actor';
import { grantRole, listStaff, removeRole } from './service';

const id = crypto.randomUUID();
const admin: Actor = { personId: id, roles: [{ role: 'superadmin', branchId: null }] };
const input = { personId: id, role: 'branch_admin', branchId: id, email: 'person@example.com' };

test('branch admins cannot list staff or grant branch admin roles and cannot remove unknown roles', async () => {
	const actor: Actor = { ...admin, roles: [{ role: 'branch_admin', branchId: id }] };
	await expect(listStaff(actor)).rejects.toBeInstanceOf(ForbiddenError);
	await expect(grantRole(actor, input)).rejects.toBeInstanceOf(ForbiddenError);
	await expect(removeRole(actor, id)).rejects.toBeInstanceOf(NotFoundError);
});

test('staff operations validate identifiers, email, pagination and the branch for each role', async () => {
	for (const invalid of [
		{ personId: 'bad' },
		{ email: 'bad' },
		{ role: 'other' },
		{ branchId: 'bad' },
		{ branchId: null },
		{ branchId: undefined },
		{ role: 'superadmin' }
	]) {
		await expect(grantRole(admin, { ...input, ...invalid })).rejects.toBeInstanceOf(ZodError);
	}
	await expect(removeRole(admin, 'bad')).rejects.toBeInstanceOf(ZodError);
	await expect(listStaff(admin, 'bad')).rejects.toBeInstanceOf(ZodError);
	await expect(listStaff(admin, null, 0)).rejects.toBeInstanceOf(ZodError);
});
