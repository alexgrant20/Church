import { asc, eq } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { financeCategories } from '../../db/schema';

export type FinanceCategory = typeof financeCategories.$inferSelect;

export function listCategories() {
	return db
		.select({
			id: financeCategories.id,
			kind: financeCategories.kind,
			name: financeCategories.name,
			archivedAt: financeCategories.archivedAt
		})
		.from(financeCategories)
		.orderBy(asc(financeCategories.kind), asc(financeCategories.id));
}

export async function lockCategory(tx: Tx, id: string, strength: 'update' | 'share') {
	const [row] = await tx
		.select()
		.from(financeCategories)
		.where(eq(financeCategories.id, id))
		.for(strength);
	return row;
}

export async function insertCategory(tx: Tx, values: typeof financeCategories.$inferInsert) {
	const [row] = await tx.insert(financeCategories).values(values).returning();
	return row;
}

export async function saveCategory(tx: Tx, id: string, fields: Partial<FinanceCategory>) {
	const [row] = await tx
		.update(financeCategories)
		.set(fields)
		.where(eq(financeCategories.id, id))
		.returning();
	return row;
}
