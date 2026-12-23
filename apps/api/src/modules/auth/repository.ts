import { alias } from 'drizzle-orm/pg-core';
import { and, eq, gt, isNotNull, isNull, lt, lte } from 'drizzle-orm';
import { db, inTransaction, type Tx } from '../../db/client';
import {
	accounts,
	branches,
	loginThrottles,
	otpCodes,
	people,
	roleAssignments,
	sessions
} from '../../db/schema';

// Role discovery precedes branch scoping, so both lookups are restricted to the sign-in identity.
const livePerson = and(eq(people.id, accounts.personId), isNull(people.deletedAt));
const liveRole = and(
	eq(roleAssignments.personId, accounts.personId),
	isNull(roleAssignments.deletedAt)
);
const homeBranch = alias(branches, 'home_branch');
const assignedBranch = eq(branches.id, roleAssignments.branchId);

// Any active account of a live person can sign in; roles only decide what they see.
export async function findAccount(tx: Tx, identity: { email: string } | { personId: string }) {
	const match =
		'email' in identity
			? eq(people.email, identity.email)
			: eq(accounts.personId, identity.personId);
	const [row] = await tx
		.select({ personId: accounts.personId, passwordHash: accounts.passwordHash })
		.from(accounts)
		.innerJoin(people, livePerson)
		.where(and(match, eq(accounts.status, 'active')))
		.for('no key update', { of: accounts });
	return row;
}

// One row per live role (or one row with null role fields for a member without roles).
export function findActorBySession(id: string, now: Date) {
	return db
		.select({
			personId: accounts.personId,
			expiresAt: sessions.expiresAt,
			fullName: people.fullName,
			homeBranchCode: homeBranch.code,
			homeBranchName: homeBranch.name,
			locale: accounts.locale,
			role: roleAssignments.role,
			branchId: roleAssignments.branchId,
			branchName: branches.name,
			branchTimezone: branches.timezone
		})
		.from(accounts)
		.innerJoin(people, livePerson)
		.innerJoin(homeBranch, eq(homeBranch.id, people.homeBranchId))
		.leftJoin(roleAssignments, liveRole)
		.leftJoin(branches, and(assignedBranch, isNull(branches.deletedAt)))
		.innerJoin(sessions, eq(sessions.personId, accounts.personId))
		.where(
			and(
				eq(sessions.id, id),
				gt(sessions.expiresAt, now),
				eq(accounts.status, 'active'),
				isNotNull(accounts.passwordHash)
			)
		);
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
