import type { GrantRoleInput } from '@grii/shared';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { accounts, branches, people, roleAssignments } from '../../db/schema';
import { livePeople } from '../person/repository';
import type { Actor } from '../scope/actor';
import { assertBranchInScope, getAccessibleBranchIds } from '../scope/scope';

const roleFields = {
	id: roleAssignments.id,
	personId: roleAssignments.personId,
	role: roleAssignments.role,
	branchId: roleAssignments.branchId
};

export function liveRoles(actor: Actor) {
	const ids = getAccessibleBranchIds(actor);
	return and(
		isNull(roleAssignments.deletedAt),
		ids === 'all' ? undefined : inArray(roleAssignments.branchId, ids)
	);
}

export function inTransaction<T>(work: (tx: Tx) => Promise<T>) {
	return db.transaction(work);
}

export async function lockGrantTarget(tx: Tx, actor: Actor, personId: string) {
	// Person removal takes this same lock before checking for live roles.
	const [person] = await tx
		.select({ id: people.id })
		.from(people)
		.where(and(eq(people.id, personId), livePeople(actor)))
		.for('no key update');
	return person;
}

export async function findGrantBranch(tx: Tx, actor: Actor, id: string) {
	assertBranchInScope(actor, id);
	const [branch] = await tx
		.select({ id: branches.id })
		.from(branches)
		.where(and(eq(branches.id, id), isNull(branches.deletedAt)))
		.for('share');
	return branch;
}

export async function findAccount(tx: Tx, personId: string) {
	const [account] = await tx
		.select({ email: accounts.email, status: accounts.status })
		.from(accounts)
		.where(eq(accounts.personId, personId))
		.for('no key update');
	return account;
}

export async function emailInUse(tx: Tx, email: string) {
	const [account] = await tx
		.select({ personId: accounts.personId })
		.from(accounts)
		.where(eq(accounts.email, email));
	return !!account;
}

export async function insertAccount(tx: Tx, personId: string, email: string) {
	const [created] = await tx
		.insert(accounts)
		.values({ personId, email })
		.onConflictDoNothing({ target: accounts.email })
		.returning({ personId: accounts.personId });
	return created;
}

export async function setAccountStatus(tx: Tx, personId: string, status: 'active' | 'suspended') {
	const [changed] = await tx
		.update(accounts)
		.set({ status })
		.where(and(eq(accounts.personId, personId), ne(accounts.status, status)))
		.returning({ personId: accounts.personId });
	return !!changed;
}

export async function insertRole(tx: Tx, input: Omit<GrantRoleInput, 'email'>) {
	const [role] = await tx
		.insert(roleAssignments)
		.values(input)
		.onConflictDoNothing()
		.returning(roleFields);
	return role;
}

export async function lockRoleHolder(tx: Tx, actor: Actor, roleId: string) {
	const [role] = await tx
		.select(roleFields)
		.from(roleAssignments)
		.innerJoin(people, eq(people.id, roleAssignments.personId))
		.where(and(eq(roleAssignments.id, roleId), liveRoles(actor), livePeople(actor)))
		.for('no key update', { of: people });
	return role;
}

export async function isLastSuperadmin(tx: Tx, actor: Actor, roleId: string) {
	// A shared lock order prevents simultaneous resignations from removing both remaining superadmins.
	const rows = await tx
		.select({ id: roleAssignments.id })
		.from(roleAssignments)
		.where(and(eq(roleAssignments.role, 'superadmin'), liveRoles(actor)))
		.orderBy(roleAssignments.id)
		.limit(2)
		.for('no key update');
	return rows.length === 1 && rows[0].id === roleId;
}

export async function markRoleRemoved(tx: Tx, actor: Actor, id: string, deletedAt: Date) {
	const [row] = await tx
		.update(roleAssignments)
		.set({ deletedAt })
		.where(and(eq(roleAssignments.id, id), liveRoles(actor)))
		.returning({ id: roleAssignments.id });
	return row;
}

export async function personHasLiveRole(tx: Tx, actor: Actor, personId: string) {
	const [role] = await tx
		.select({ id: roleAssignments.id })
		.from(roleAssignments)
		.where(and(eq(roleAssignments.personId, personId), liveRoles(actor)))
		.limit(1);
	return !!role;
}
