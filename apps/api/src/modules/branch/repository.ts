import { and, asc, eq, gt, inArray, isNull } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { branches } from '../../db/schema/branch';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';

const editable = {
	name: branches.name,
	addressLine: branches.addressLine,
	city: branches.city,
	timezone: branches.timezone
};
const columns = {
	id: branches.id,
	code: branches.code,
	...editable,
	updatedAt: branches.updatedAt
};
type BranchFields = Pick<typeof branches.$inferInsert, keyof typeof editable>;

function liveBranches(actor: Actor) {
	const ids = getAccessibleBranchIds(actor);
	return and(isNull(branches.deletedAt), ids === 'all' ? undefined : inArray(branches.id, ids));
}

export { inTransaction } from '../../db/client';

export async function branchPage(actor: Actor, cursor: string | undefined, limit: number) {
	const rows = await db
		.select(columns)
		.from(branches)
		.where(and(liveBranches(actor), cursor ? gt(branches.id, cursor) : undefined))
		.orderBy(asc(branches.id))
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items[limit - 1].id : null };
}

export async function branchOptionPage(cursor: string | undefined, limit: number) {
	const rows = await db
		.select({ id: branches.id, name: branches.name })
		.from(branches)
		.where(and(isNull(branches.deletedAt), cursor ? gt(branches.id, cursor) : undefined))
		.orderBy(branches.id)
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
}

export async function insertBranch(tx: Tx, values: BranchFields & { code: string }) {
	const [row] = await tx
		.insert(branches)
		.values(values)
		.onConflictDoNothing({ target: branches.code, where: isNull(branches.deletedAt) })
		.returning(columns);
	return row;
}

function branchById(connection: Tx | typeof db, actor: Actor, id: string) {
	return connection
		.select(columns)
		.from(branches)
		.where(and(eq(branches.id, id), liveBranches(actor)));
}

export async function readBranch(actor: Actor, id: string) {
	const [row] = await branchById(db, actor, id);
	return row;
}

export async function findBranchFields(tx: Tx, actor: Actor, id: string) {
	const [row] = await branchById(tx, actor, id).for('no key update');
	return row;
}

export async function updateBranchFields(
	tx: Tx,
	actor: Actor,
	id: string,
	updatedAt: Date,
	values: BranchFields
) {
	const [row] = await tx
		.update(branches)
		.set(values)
		.where(and(eq(branches.id, id), liveBranches(actor), eq(branches.updatedAt, updatedAt)))
		.returning(columns);
	return row;
}
