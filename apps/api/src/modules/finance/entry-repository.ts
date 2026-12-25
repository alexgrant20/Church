import type { FinanceEntryKind } from '@grii/shared';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { attachments, financeCategories, financeEntries, people } from '../../db/schema';

export type FinanceEntry = typeof financeEntries.$inferSelect;
type NewEntry = typeof financeEntries.$inferInsert;

const live = isNull(financeEntries.deletedAt);

export function entryRows(
	branchId: string,
	[from, until]: [string, string],
	limit: number,
	kind?: FinanceEntryKind,
	cursor?: [string, string]
) {
	return db
		.select({
			id: financeEntries.id,
			kind: financeEntries.kind,
			date: financeEntries.date,
			amount: financeEntries.amount,
			place: financeEntries.place,
			toPlace: financeEntries.toPlace,
			categoryId: financeEntries.categoryId,
			categoryName: financeCategories.name,
			note: financeEntries.note,
			recordedBy: people.fullName,
			receiptId: attachments.id,
			updatedAt: financeEntries.updatedAt
		})
		.from(financeEntries)
		.innerJoin(people, eq(people.id, financeEntries.recordedByPersonId))
		.leftJoin(financeCategories, eq(financeCategories.id, financeEntries.categoryId))
		.leftJoin(
			attachments,
			and(
				eq(attachments.ownerType, 'finance_receipt'),
				eq(attachments.ownerId, financeEntries.id),
				isNull(attachments.deletedAt)
			)
		)
		.where(
			and(
				eq(financeEntries.branchId, branchId),
				live,
				gte(financeEntries.date, from),
				lt(financeEntries.date, until),
				kind && eq(financeEntries.kind, kind),
				cursor && sql`(${financeEntries.date}, ${financeEntries.id}) < (${cursor[0]}, ${cursor[1]})`
			)
		)
		.orderBy(desc(financeEntries.date), desc(financeEntries.id))
		.limit(limit + 1);
}

export async function findEntry(id: string, conn: Tx | typeof db = db) {
	const [row] = await conn
		.select()
		.from(financeEntries)
		.where(and(eq(financeEntries.id, id), live));
	return row;
}

export async function insertEntry(tx: Tx, values: NewEntry) {
	const [row] = await tx.insert(financeEntries).values(values).returning();
	return row;
}

export async function saveEntry(tx: Tx, id: string, fields: Partial<FinanceEntry>) {
	const [row] = await tx
		.update(financeEntries)
		.set(fields)
		.where(eq(financeEntries.id, id))
		.returning();
	return row;
}

const offeringDay = (branchId: string, date: string) =>
	and(
		eq(financeEntries.branchId, branchId),
		eq(financeEntries.date, date),
		eq(financeEntries.kind, 'offering')
	);

export function offeringRows(branchId: string, date: string, conn: Tx | typeof db = db) {
	return conn
		.select()
		.from(financeEntries)
		.where(and(offeringDay(branchId, date), live));
}

// Counts removed rows too, so every write to the day changes it.
export async function offeringVersion(branchId: string, date: string, conn: Tx | typeof db = db) {
	const [row] = await conn
		.select({
			version: sql<string>`count(*) || '/' || coalesce(max(${financeEntries.updatedAt})::text, '')`
		})
		.from(financeEntries)
		.where(offeringDay(branchId, date));
	return row.version;
}

export function saveOfferings(tx: Tx, rows: NewEntry[]) {
	return tx
		.insert(financeEntries)
		.values(rows)
		.onConflictDoUpdate({
			target: [
				financeEntries.branchId,
				financeEntries.date,
				financeEntries.categoryId,
				financeEntries.place
			],
			targetWhere: sql`${financeEntries.kind} = 'offering' and ${financeEntries.deletedAt} is null`,
			set: {
				amount: sql`excluded.amount`,
				updatedAt: sql`greatest(clock_timestamp(), ${financeEntries.updatedAt} + interval '1 millisecond')`
			}
		})
		.returning();
}

export async function removeEntries(tx: Tx, ids: string[]) {
	await tx
		.update(financeEntries)
		.set({ deletedAt: new Date() })
		.where(inArray(financeEntries.id, ids));
}
