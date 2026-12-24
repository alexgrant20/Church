import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { accounts, notifications, people } from '../../db/schema';

export function findReceivers(tx: Tx, personIds: string[]) {
	return tx
		.select({ id: people.id, email: people.email, locale: accounts.locale })
		.from(people)
		.leftJoin(accounts, eq(accounts.personId, people.id))
		.where(and(inArray(people.id, personIds), isNull(people.deletedAt)));
}

type NewNotification = Pick<typeof notifications.$inferInsert, 'personId' | 'kind' | 'data'>;

export async function insertNotifications(tx: Tx, rows: NewNotification[]) {
	if (rows.length) await tx.insert(notifications).values(rows);
}

export async function purgeNotifications(cutoff: Date) {
	await db.delete(notifications).where(lt(notifications.createdAt, cutoff));
}
