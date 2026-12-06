import { and, eq, isNotNull, isNull, lt, lte } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import {
	accounts,
	branches,
	loginThrottles,
	otpCodes,
	people,
	roleAssignments,
	sessions
} from '../../db/schema';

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
const activeStaff = and(eq(accounts.status, 'active'), isNull(branches.deletedAt));

export async function findStaffAccount(tx: Tx, identity: { email: string } | { personId: string }) {
	const match =
		'email' in identity
			? eq(accounts.email, identity.email)
			: eq(accounts.personId, identity.personId);
	const [row] = await tx
		.select({ personId: accounts.personId, passwordHash: accounts.passwordHash })
		.from(accounts)
		.innerJoin(people, livePerson)
		.innerJoin(roleAssignments, liveRole)
		.leftJoin(branches, assignedBranch)
		.where(and(match, activeStaff))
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
		.where(and(eq(accounts.personId, personId), activeStaff, isNotNull(accounts.passwordHash)));
}

export async function markLoggedIn(tx: Tx, personId: string) {
	await tx.update(accounts).set({ lastLoginAt: new Date() }).where(eq(accounts.personId, personId));
}

export async function updatePassword(tx: Tx, personId: string, passwordHash: string) {
	await tx
		.update(accounts)
		.set({ passwordHash, passwordSetAt: new Date() })
		.where(eq(accounts.personId, personId));
}

export function purgeAuthData(now: Date, cutoff: Date) {
	return inTransaction(async (tx) => {
		await tx.delete(sessions).where(lte(sessions.expiresAt, now));
		await tx.delete(otpCodes).where(lt(otpCodes.createdAt, cutoff));
		await tx.delete(loginThrottles).where(lt(loginThrottles.updatedAt, cutoff));
	});
}
