import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { accounts, notifications, people } from '../../db/schema';

export function findReceivers(tx: Tx, personIds: string[]) {
	return tx
		.select({ id: people.id, email: people.email, locale: accounts.locale })
		.from(people)
		.leftJoin(accounts, eq(accounts.personId, people.id))
		.where(and(inArray(people.id, personIds), isNull(people.deletedAt)));
}

export type NewNotification = Pick<typeof notifications.$inferInsert, 'personId' | 'kind' | 'data'>;

export async function insertNotifications(tx: Tx, rows: NewNotification[]) {
	if (rows.length) await tx.insert(notifications).values(rows);
}

export async function purgeNotifications(cutoff: Date) {
	await db.delete(notifications).where(lt(notifications.createdAt, cutoff));
}

// UUID v7 ids sort by creation time, so the id alone is the keyset.
export async function notificationPage(
	personId: string,
	{ cursor, limit }: { cursor?: string; limit: number }
) {
	const rows = await db
		.select({
			id: notifications.id,
			kind: notifications.kind,
			data: notifications.data,
			readAt: notifications.readAt,
			createdAt: notifications.createdAt
		})
		.from(notifications)
		.where(
			and(eq(notifications.personId, personId), cursor ? lt(notifications.id, cursor) : undefined)
		)
		.orderBy(desc(notifications.id))
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items[limit - 1].id : null };
}

const unreadOf = (personId: string) =>
	and(eq(notifications.personId, personId), isNull(notifications.readAt));

export function countUnread(personId: string) {
	return db.$count(notifications, unreadOf(personId));
}

/** Keeps the first time it was read. Returns whether this person has such a notification. */
export async function markRead(personId: string, id: string) {
	const rows = await db
		.update(notifications)
		.set({ readAt: sql`coalesce(${notifications.readAt}, now())` })
		.where(and(eq(notifications.personId, personId), eq(notifications.id, id)))
		.returning({ id: notifications.id });
	return rows.length > 0;
}

/** A line saved late can sort between two that were seen, so the newest id alone is not enough. */
export async function markSeen(personId: string, seen: string[]) {
	const [oldest] = seen.toSorted();
	await db
		.update(notifications)
		.set({ readAt: sql`now()` })
		.where(
			and(unreadOf(personId), or(inArray(notifications.id, seen), lt(notifications.id, oldest)))
		);
}
