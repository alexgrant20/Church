import { and, eq, inArray, isNull, sql, type AnyColumn } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { branches } from '../../db/schema';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';

export function writableBranches(actor: Actor, branchId: AnyColumn = branches.id) {
	const ids = getAccessibleBranchIds(actor);
	return ids === 'all' ? undefined : ids.length ? inArray(branchId, ids) : sql`false`;
}

export async function activeBranch(actor: Actor, id: string, conn: Tx | typeof db = db) {
	const [branch] = await conn
		.select({ id: branches.id, timezone: branches.timezone, name: branches.name })
		.from(branches)
		.where(and(eq(branches.id, id), isNull(branches.deletedAt), writableBranches(actor)));
	return branch;
}
