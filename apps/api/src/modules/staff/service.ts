import { grantRoleInput, staffListQuery, staffRoleParams, type GrantRoleInput } from '@grii/shared';
import type { Tx } from '../../db/client';
import { NotFoundError, ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import { ensureAccount } from '../account/service';
import { recordAudit } from '../audit/record';
import { endAllSessions } from '../auth/session/session';
import type { Actor } from '../scope/actor';
import { requireSuperadmin } from '../scope/scope';
import { staffPage } from './list-repository';
import { givePersonEmail } from '../person/service';
import {
	findAccountStatus,
	findGrantBranch,
	inTransaction,
	insertRole,
	isLastSuperadmin,
	lockGrantTarget,
	lockRoleHolder,
	markRoleRemoved,
	personHasLiveRole,
	setAccountStatus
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
	if (!person.email) await givePersonEmail(tx, actor.personId, person, email);
	const account = await findAccountStatus(tx, person.id);
	if (!account) {
		await ensureAccount(tx, actor.personId, { ...person, email });
		return undefined;
	}
	if (account.status === 'suspended') {
		await setAccountStatus(tx, person.id, 'active');
		return diffChanges(account, { status: 'active' });
	}
}

type Assignment = Omit<GrantRoleInput, 'email'> & { id: string };

function auditRoleChange(
	tx: Tx,
	actor: Actor,
	role: Assignment,
	action: 'staff.role_granted' | 'staff.role_removed',
	roleDiff: object,
	accountDiff?: object
) {
	const common = { actorPersonId: actor.personId, action, branchId: role.branchId };
	const entries = [{ ...common, entityType: 'role_assignment', entityId: role.id, diff: roleDiff }];
	if (accountDiff)
		entries.push({ ...common, entityType: 'account', entityId: role.personId, diff: accountDiff });
	return recordAudit(tx, entries);
}

export async function grantRole(actor: Actor, input: unknown) {
	requireSuperadmin(actor);
	const { email, ...assignment } = grantRoleInput.parse(input);
	const { personId, branchId } = assignment;
	return inTransaction(async (tx) => {
		const person = await lockGrantTarget(tx, actor, personId);
		if (!person) throw new NotFoundError();
		if (branchId && !(await findGrantBranch(tx, actor, branchId))) throw new NotFoundError();
		const accountDiff = await activateAccount(tx, actor, person, email);
		const role = await insertRole(tx, assignment);
		if (!role) throw new ValidationError({ role: 'error_role_exists' });
		await auditRoleChange(
			tx,
			actor,
			role,
			'staff.role_granted',
			createdDiff(assignment),
			accountDiff
		);
		return role;
	});
}

export async function removeRole(actor: Actor, roleId: string) {
	requireSuperadmin(actor);
	staffRoleParams.parse({ id: roleId });
	return inTransaction(async (tx) => {
		const role = await lockRoleHolder(tx, actor, roleId);
		if (!role) throw new NotFoundError();
		if (role.role === 'superadmin' && (await isLastSuperadmin(tx, actor, roleId)))
			throw new ValidationError({ role: 'error_last_superadmin' });
		const deletedAt = new Date();
		if (!(await markRoleRemoved(tx, actor, roleId, deletedAt))) throw new NotFoundError();
		let accountDiff;
		if (!(await personHasLiveRole(tx, actor, role.personId))) {
			if (await setAccountStatus(tx, role.personId, 'suspended'))
				accountDiff = diffChanges({ status: 'active' }, { status: 'suspended' });
			await endAllSessions(tx, role.personId);
		}
		await auditRoleChange(
			tx,
			actor,
			role,
			'staff.role_removed',
			diffChanges({ deletedAt: null }, { deletedAt }),
			accountDiff
		);
		return {};
	});
}
