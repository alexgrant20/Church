import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { emailCodes, ipThrottles } from '../../../db/schema';

export type CodePurpose = (typeof emailCodes.$inferSelect)['purpose'];
type NewCode = typeof emailCodes.$inferInsert;

export async function countIpHits(
	conn: Tx | typeof db,
	hits: { ipHash: string; count: number }[],
	action: typeof ipThrottles.$inferSelect.action,
	windowSeconds = 3600
) {
	// Each action keeps its own window length.
	const rows = await conn
		.insert(ipThrottles)
		.values(
			hits
				.toSorted((a, b) => a.ipHash.localeCompare(b.ipHash))
				.map((hit) => ({ ...hit, action, windowStartedAt: new Date() }))
		)
		.onConflictDoUpdate({
			target: [ipThrottles.ipHash, ipThrottles.action],
			set: {
				count: sql`case when ${ipThrottles.windowStartedAt} < now() - make_interval(secs => ${windowSeconds}) then excluded.count else ${ipThrottles.count} + excluded.count end`,
				windowStartedAt: sql`case when ${ipThrottles.windowStartedAt} < now() - make_interval(secs => ${windowSeconds}) then now() else ${ipThrottles.windowStartedAt} end`
			}
		})
		.returning({ count: ipThrottles.count, ipHash: ipThrottles.ipHash });
	return rows;
}

export async function countIpHit(
	tx: Tx,
	ipHash: string,
	action: typeof ipThrottles.$inferSelect.action,
	windowSeconds = 3600
) {
	const [row] = await countIpHits(tx, [{ ipHash, count: 1 }], action, windowSeconds);
	return row.count;
}

export async function recentCodeCount(
	tx: Tx,
	emailHash: string,
	purpose: CodePurpose,
	since: Date
) {
	await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${emailHash}))`);
	return tx.$count(
		emailCodes,
		and(
			eq(emailCodes.emailHash, emailHash),
			eq(emailCodes.purpose, purpose),
			gt(emailCodes.createdAt, since)
		)
	);
}

export async function insertCode(tx: Tx, code: NewCode) {
	await tx.insert(emailCodes).values(code);
}

export async function findOpenCode(tx: Tx, challengeHash: string, purpose: CodePurpose) {
	const [row] = await tx
		.select()
		.from(emailCodes)
		.where(
			and(
				eq(emailCodes.challengeHash, challengeHash),
				eq(emailCodes.purpose, purpose),
				isNull(emailCodes.verifiedAt),
				gt(emailCodes.expiresAt, new Date()),
				lt(emailCodes.attempts, 5)
			)
		)
		.for('update');
	return row;
}

export async function updateCode(tx: Tx, id: string, change: Partial<NewCode>) {
	await tx.update(emailCodes).set(change).where(eq(emailCodes.id, id));
}

export async function consumeCode(tx: Tx, challengeHash: string, purpose: CodePurpose) {
	const [row] = await tx
		.update(emailCodes)
		.set({ consumedAt: new Date() })
		.where(
			and(
				eq(emailCodes.challengeHash, challengeHash),
				eq(emailCodes.purpose, purpose),
				gt(emailCodes.verifiedAt, sql`now() - interval '30 minutes'`),
				isNull(emailCodes.consumedAt)
			)
		)
		.returning({ email: emailCodes.email, personId: emailCodes.personId });
	return row;
}

export async function purgeCodes(cutoff: Date) {
	await db.delete(emailCodes).where(lt(emailCodes.createdAt, cutoff));
	await db.delete(ipThrottles).where(lt(ipThrottles.windowStartedAt, cutoff));
}

export function countBookingHits(hits: { ipHash: string; count: number }[]) {
	return countIpHits(db, hits, 'booking', 60);
}
