import { and, eq, gt, inArray, lte } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { sessions } from '../../../db/schema';

export async function insertSession(tx: Tx, row: typeof sessions.$inferInsert) {
	await tx.insert(sessions).values(row);
}

export async function findSession(id: string, now: Date) {
	const [row] = await db
		.select({ personId: sessions.personId, expiresAt: sessions.expiresAt })
		.from(sessions)
		.where(and(eq(sessions.id, id), gt(sessions.expiresAt, now)));
	return row;
}

export async function renewSession(tx: Tx, id: string, due: Date, now: Date, expiresAt: Date) {
	const rows = await tx
		.update(sessions)
		.set({ expiresAt })
		.where(and(eq(sessions.id, id), gt(sessions.expiresAt, now), lte(sessions.expiresAt, due)))
		.returning({ personId: sessions.personId });
	return rows[0];
}

export async function deleteSession(tx: Tx, id: string) {
	await tx.delete(sessions).where(eq(sessions.id, id));
}

export async function deletePersonSessions(tx: Tx, personIds: string[]) {
	await tx.delete(sessions).where(inArray(sessions.personId, personIds));
}
