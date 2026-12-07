import { and, eq, gt, gte, isNull, lt } from 'drizzle-orm';
import type { Tx } from '../../../db/client';
import { accounts, otpCodes } from '../../../db/schema';

export type Purpose = typeof otpCodes.$inferSelect.purpose;

export async function lockCodeOwner(tx: Tx, personId: string) {
	await tx
		.select({ id: accounts.personId })
		.from(accounts)
		.where(eq(accounts.personId, personId))
		.for('no key update');
}

export function recentCodes(tx: Tx, personId: string, purpose: Purpose, since: Date) {
	return tx
		.select({ createdAt: otpCodes.createdAt })
		.from(otpCodes)
		.where(
			and(
				eq(otpCodes.personId, personId),
				eq(otpCodes.purpose, purpose),
				gte(otpCodes.createdAt, since)
			)
		);
}

export async function replaceCode(tx: Tx, row: typeof otpCodes.$inferInsert) {
	await tx
		.update(otpCodes)
		.set({ consumedAt: new Date() })
		.where(
			and(
				eq(otpCodes.personId, row.personId),
				eq(otpCodes.purpose, row.purpose),
				isNull(otpCodes.consumedAt)
			)
		);
	await tx.insert(otpCodes).values(row);
}

export async function findLiveCode(
	tx: Tx,
	challengeHash: string,
	purpose: Purpose,
	maxAttempts: number
) {
	const challenge = and(eq(otpCodes.challengeHash, challengeHash), eq(otpCodes.purpose, purpose));
	// Lock in the same order as issuance so replacement and verification cannot deadlock.
	const [owner] = await tx
		.select({ id: accounts.personId })
		.from(otpCodes)
		.innerJoin(accounts, eq(accounts.personId, otpCodes.personId))
		.where(challenge)
		.for('no key update', { of: accounts });
	if (!owner) return;
	const [code] = await tx
		.select({
			id: otpCodes.id,
			personId: otpCodes.personId,
			hash: otpCodes.codeHash,
			attempts: otpCodes.attempts
		})
		.from(otpCodes)
		.where(
			and(
				challenge,
				isNull(otpCodes.consumedAt),
				gt(otpCodes.expiresAt, new Date()),
				lt(otpCodes.attempts, maxAttempts)
			)
		);
	return code;
}

export async function updateCode(
	tx: Tx,
	id: string,
	change: { attempts: number } | { consumedAt: Date }
) {
	await tx.update(otpCodes).set(change).where(eq(otpCodes.id, id));
}
