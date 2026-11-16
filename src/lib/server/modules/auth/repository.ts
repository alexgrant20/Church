import { db } from '$lib/server/db/client';
import { accounts, people, sessions, loginThrottles } from '$lib/server/db/schema';
import { roleAssignments } from '$lib/server/db/schema/roles';
import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import type { Transaction } from '$lib/server/db/client';
import { config } from '$lib/server/config';
import type { Identifier } from './identifier';

const LOCK_MS = 2 * 60_000;

const accountColumns = {
	personId: accounts.personId,
	passwordHash: accounts.passwordHash,
	status: accounts.status,
	email: accounts.email,
	phone: accounts.phone,
	activatedAt: accounts.activatedAt,
	preferredLocale: people.preferredLocale
};
export type LoginAccount = NonNullable<Awaited<ReturnType<typeof findAccountByIdentifier>>>;

async function findOneAccount(where: SQL) {
	const [account] = await db
		.select(accountColumns)
		.from(accounts)
		.innerJoin(people, eq(people.id, accounts.personId))
		.where(and(where, isNull(people.deletedAt)))
		.limit(1);
	return account ?? null;
}

export function findAccountByIdentifier(identifier: Identifier) {
	return findOneAccount(
		identifier.kind === 'email'
			? sql`lower(${accounts.email}) = ${identifier.value}`
			: eq(accounts.phone, identifier.value)
	);
}

// Resend only reaches active accounts, same as a fresh login.
export async function findContactByPersonId(personId: string) {
	const account = await findOneAccount(eq(accounts.personId, personId));
	return account?.status === 'active' ? account : null;
}

const activatable = and(isNull(accounts.activatedAt), eq(accounts.status, 'active'));

export async function findActivatableByIdentifier(identifier: Identifier) {
	const account = await findAccountByIdentifier(identifier);
	return account && !account.activatedAt && account.status === 'active' ? account : null;
}

export async function findActivatableByPersonId(personId: string) {
	return findOneAccount(and(eq(accounts.personId, personId), activatable)!);
}

export async function setPassword(tx: Transaction, personId: string, passwordHash: string) {
	const rows = await tx
		.update(accounts)
		.set({ passwordHash, activatedAt: new Date() })
		.where(and(eq(accounts.personId, personId), activatable))
		.returning({ personId: accounts.personId });
	return rows.length === 1;
}

export async function deleteSessionsByPersonId(tx: Transaction, personId: string) {
	await tx.delete(sessions).where(eq(sessions.personId, personId));
}

// One statement counts the attempt and decides it. A locked row is left untouched (the WHERE on
// the conflict update), so no row comes back and the attempt is refused without extending the lock.
// The attempt that reaches the limit still runs, and sets the lock for the ones after it.
// Time is compared on the JS side so tests can fake Date. An expired lock restarts the count.
export async function reserveAttempt(identifierHash: string): Promise<boolean> {
	const now = new Date();
	const nowSql = sql`${now.toISOString()}::timestamptz`;
	const lockUntil = sql`${new Date(now.getTime() + LOCK_MS).toISOString()}::timestamptz`;
	const max = config.LOGIN_MAX_FAILED_ATTEMPTS;
	const count = sql`case when ${loginThrottles.lockedUntil} <= ${nowSql} then 1 else ${loginThrottles.failedCount} + 1 end`;
	const rows = await db
		.insert(loginThrottles)
		.values({
			identifierHash,
			failedCount: 1,
			lockedUntil: max <= 1 ? new Date(now.getTime() + LOCK_MS) : null
		})
		.onConflictDoUpdate({
			target: loginThrottles.identifierHash,
			set: {
				failedCount: count,
				lockedUntil: sql`case when ${count} >= ${max} then ${lockUntil} else null end`,
				updatedAt: now
			},
			setWhere: sql`${loginThrottles.lockedUntil} is null or ${loginThrottles.lockedUntil} <= ${nowSql}`
		})
		.returning({ id: loginThrottles.identifierHash });
	return rows.length > 0;
}

export async function deleteThrottle(identifierHash: string) {
	await db.delete(loginThrottles).where(eq(loginThrottles.identifierHash, identifierHash));
}

export async function findRoleAssignmentsByPersonId(personId: string) {
	return db
		.select()
		.from(roleAssignments)
		.where(and(eq(roleAssignments.personId, personId), isNull(roleAssignments.deletedAt)));
}

export async function insertSession(
	tx: Transaction,
	data: { id: string; personId: string; expiresAt: Date }
) {
	const [session] = await tx.insert(sessions).values(data).returning();
	return session;
}

export async function touchLastLogin(tx: Transaction, personId: string) {
	await tx.update(accounts).set({ lastLoginAt: new Date() }).where(eq(accounts.personId, personId));
}

export async function findSessionById(sessionId: string) {
	const [row] = await db
		.select({
			expiresAt: sessions.expiresAt,
			actingAsPersonId: sessions.actingAsPersonId,
			personId: people.id,
			fullName: people.fullName
		})
		.from(sessions)
		.innerJoin(people, eq(sessions.personId, people.id))
		// A suspended account loses its sessions at once, even before they are deleted.
		.innerJoin(
			accounts,
			and(eq(accounts.personId, sessions.personId), eq(accounts.status, 'active'))
		)
		.where(and(eq(sessions.id, sessionId), isNull(people.deletedAt)))
		.limit(1);
	return row ?? null;
}

export async function deleteSessionById(sessionId: string) {
	await db.delete(sessions).where(eq(sessions.id, sessionId));
}
