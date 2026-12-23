import { grantRoleInput, staffListQuery, staffRoleParams, type GrantRoleInput } from '@grii/shared';
import type { Tx } from '../../db/client';
import { ForbiddenError, NotFoundError, ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import { ensureAccount } from '../account/service';
import { recordAudit } from '../audit/record';
import type { Actor } from '../scope/actor';
import { assertBranchInScope, isBranchAdminOrSuper, requireSuperadmin } from '../scope/scope';
import { staffPage } from './list-repository';
import { assertMayChangeLogin, givePersonEmail } from '../person/service';
import {
	findGrantBranch,
	inTransaction,
	insertRole,
	isLastSuperadmin,
	lockGrantTarget,
	lockRoleHolder,
	markRoleRemoved
} from './repository';

export async function listStaff(actor: Actor, cursor: string | null = null, limit?: number) {
	requireSuperadmin(actor);
	const page = staffListQuery.parse({ cursor: cursor ?? undefined, limit });
	return staffPage(actor, page.cursor, Math.min(page.limit, 100));
}

type GrantTarget = { id: string; email: string | null; homeBranchId: string };

// The login is the person's email: a grant either confirms it or gives the person one.
async function activateAccount(tx: Tx, actor: Actor, person: GrantTarget, email: string) {
	if (person.email && person.email !== email)
		throw new ValidationError({ email: 'error_email_mismatch' });
	if (!person.email) {
		await assertMayChangeLogin(actor, person.id, 'email', tx);
		await givePersonEmail(tx, actor.personId, person, email);
	}
	await ensureAccount(tx, actor.personId, { ...person, email });
}

type Assignment = Omit<GrantRoleInput, 'email'> & { id: string };

function auditRoleChange(
	tx: Tx,
	actor: Actor,
	role: Assignment,
	action: 'staff.role_granted' | 'staff.role_removed',
	diff: object
) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		action,
		branchId: role.branchId,
		entityType: 'role_assignment',
		entityId: role.id,
		diff
	});
}

export async function grantRole(actor: Actor, input: unknown) {
	if (!isBranchAdminOrSuper(actor)) throw new ForbiddenError();
	const { email, ...assignment } = grantRoleInput.parse(input);
	const { personId, branchId } = assignment;
	if (assignment.role !== 'usher') requireSuperadmin(actor);
	else if (branchId) assertBranchInScope(actor, branchId);
	return inTransaction(async (tx) => {
		const person = await lockGrantTarget(tx, actor, personId);
		if (!person) throw new NotFoundError();
		if (branchId && !(await findGrantBranch(tx, actor, branchId))) throw new NotFoundError();
		await activateAccount(tx, actor, person, email);
		const role = await insertRole(tx, assignment);
		if (!role) throw new ValidationError({ role: 'error_role_exists' });
		await auditRoleChange(tx, actor, role, 'staff.role_granted', createdDiff(assignment));
		return role;
	});
}

export async function removeRole(actor: Actor, roleId: string) {
	if (!isBranchAdminOrSuper(actor)) throw new ForbiddenError();
	staffRoleParams.parse({ id: roleId });
	return inTransaction(async (tx) => {
		const role = await lockRoleHolder(tx, actor, roleId);
		if (!role) throw new NotFoundError();
		if (role.role !== 'usher') requireSuperadmin(actor);
		if (role.role === 'superadmin' && (await isLastSuperadmin(tx, actor, roleId)))
			throw new ValidationError({ role: 'error_last_superadmin' });
		const deletedAt = new Date();
		if (!(await markRoleRemoved(tx, actor, roleId, deletedAt))) throw new NotFoundError();
		// The account outlives the role: the person keeps a member login.
		await auditRoleChange(
			tx,
			actor,
			role,
			'staff.role_removed',
			diffChanges({ deletedAt: null }, { deletedAt })
		);
		return {};
	});
}
