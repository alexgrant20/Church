import { and, eq, isNull, min } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { branches, cashbooks, financeEntries } from '../../db/schema';

export type Cashbook = typeof cashbooks.$inferSelect;
export type LockedBook = Cashbook & { timezone: string };

export async function findBranchBook(branchId: string) {
	const [row] = await db
		.select({ timezone: branches.timezone, book: cashbooks })
		.from(branches)
		.leftJoin(cashbooks, eq(cashbooks.branchId, branches.id))
		.where(and(eq(branches.id, branchId), isNull(branches.deletedAt)));
	return row;
}

// Every finance write takes this lock, so entries and the closing of a month never overlap.
export async function lockBook(tx: Tx, branchId: string): Promise<LockedBook | undefined> {
	const [row] = await tx
		.select({ timezone: branches.timezone, book: cashbooks })
		.from(cashbooks)
		.innerJoin(branches, and(eq(branches.id, cashbooks.branchId), isNull(branches.deletedAt)))
		.where(eq(cashbooks.branchId, branchId))
		.for('update', { of: cashbooks });
	return row && { ...row.book, timezone: row.timezone };
}

export async function insertBook(tx: Tx, values: typeof cashbooks.$inferInsert) {
	const [row] = await tx.insert(cashbooks).values(values).onConflictDoNothing().returning();
	return row;
}

export async function saveBook(tx: Tx, branchId: string, fields: Partial<Cashbook>) {
	const [row] = await tx
		.update(cashbooks)
		.set(fields)
		.where(eq(cashbooks.branchId, branchId))
		.returning();
	return row;
}

export async function firstEntryDate(tx: Tx, branchId: string) {
	const [row] = await tx
		.select({ date: min(financeEntries.date) })
		.from(financeEntries)
		.where(and(eq(financeEntries.branchId, branchId), isNull(financeEntries.deletedAt)));
	return row.date;
}
