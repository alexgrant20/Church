import { eq, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { loginThrottles } from '../../../db/schema';
import { inTransaction } from '../repository';

export function withIdentifierLock<T>(hash: string, work: (tx: Tx) => Promise<T>) {
	return inTransaction(async (tx) => {
		// A first attempt has no row to lock, and successful attempts delete the row.
		await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${hash}, 0))`);
		return work(tx);
	});
}

export async function findThrottle(hash: string, tx?: Tx) {
	const [row] = await (tx ?? db)
		.select({
			failedCount: loginThrottles.failedCount,
			lockedUntil: loginThrottles.lockedUntil
		})
		.from(loginThrottles)
		.where(eq(loginThrottles.identifierHash, hash));
	return row;
}

export async function saveThrottle(
	tx: Tx,
	hash: string,
	failedCount: number,
	lockedUntil: Date | null
) {
	const state = { failedCount, lockedUntil };
	await tx
		.insert(loginThrottles)
		.values({ identifierHash: hash, ...state })
		.onConflictDoUpdate({ target: loginThrottles.identifierHash, set: state });
}

export async function removeThrottle(tx: Tx, hash: string) {
	await tx.delete(loginThrottles).where(eq(loginThrottles.identifierHash, hash));
}
