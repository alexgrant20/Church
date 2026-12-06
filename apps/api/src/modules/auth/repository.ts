import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { accounts, branches, people, roleAssignments } from '../../db/schema';

export function inTransaction<T>(work: (tx: Tx) => Promise<T>) {
	return db.transaction(work);
}

// Role discovery precedes branch scoping, so both lookups are restricted to the sign-in identity.
const livePerson = and(eq(people.id, accounts.personId), isNull(people.deletedAt));
const liveRole = and(
	eq(roleAssignments.personId, accounts.personId),
	isNull(roleAssignments.deletedAt)
);
const assignedBranch = eq(branches.id, roleAssignments.branchId);
const eligible = and(
	eq(accounts.status, 'active'),
	isNotNull(accounts.passwordHash),
	isNull(branches.deletedAt)
);

export async function findLoginAccount(tx: Tx, email: string) {
	const [row] = await tx
		.select({ personId: accounts.personId, passwordHash: accounts.passwordHash })
		.from(accounts)
		.innerJoin(people, livePerson)
		.innerJoin(roleAssignments, liveRole)
		.leftJoin(branches, assignedBranch)
		.where(and(eq(accounts.email, email), eligible))
		.limit(1)
		.for('no key update', { of: accounts });
	return row;
}

export function findStaffRoles(personId: string, tx?: Tx) {
	return (tx ?? db)
		.select({
			fullName: people.fullName,
			role: roleAssignments.role,
			branchId: roleAssignments.branchId,
			branchName: branches.name
		})
		.from(accounts)
		.innerJoin(people, livePerson)
		.innerJoin(roleAssignments, liveRole)
		.leftJoin(branches, assignedBranch)
		.where(and(eq(accounts.personId, personId), eligible));
}

export async function markLoggedIn(tx: Tx, personId: string) {
	await tx.update(accounts).set({ lastLoginAt: new Date() }).where(eq(accounts.personId, personId));
}
