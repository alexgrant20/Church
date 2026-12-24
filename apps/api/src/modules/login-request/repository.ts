import type { Locale } from '@grii/shared';
import { and, count, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { accounts, loginRequests, people } from '../../db/schema';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';

function inScope(actor: Actor) {
	const ids = getAccessibleBranchIds(actor);
	return and(
		isNull(loginRequests.deletedAt),
		ids === 'all' ? undefined : inArray(loginRequests.branchId, ids)
	);
}

export async function findLoginTarget(tx: Tx, memberId: string, birthDate: string) {
	const [row] = await tx
		.select({ id: people.id, homeBranchId: people.homeBranchId })
		.from(people)
		.where(
			and(
				eq(people.memberId, memberId),
				eq(people.birthDate, birthDate),
				isNull(people.email),
				isNull(people.deletedAt)
			)
		);
	return row;
}

// The partial unique index keeps one pending request per person; a second is skipped.
export async function insertLoginRequest(tx: Tx, values: typeof loginRequests.$inferInsert) {
	const [row] = await tx
		.insert(loginRequests)
		.values(values)
		.onConflictDoNothing()
		.returning({ id: loginRequests.id });
	return row;
}

type Page = { cursor?: string; branchId?: string; limit: number };

// The list and the count share this, so the number always matches what the page shows.
function pendingWhere(actor: Actor, branchId?: string) {
	return and(
		inScope(actor),
		eq(loginRequests.status, 'pending'),
		// A request is moot once the person is removed or has an email.
		isNull(people.deletedAt),
		isNull(people.email),
		branchId ? eq(loginRequests.branchId, branchId) : undefined
	);
}

export async function countPendingLoginRequests(actor: Actor, branchId?: string) {
	const [row] = await db
		.select({ count: count() })
		.from(loginRequests)
		.innerJoin(people, eq(people.id, loginRequests.personId))
		.where(pendingWhere(actor, branchId));
	return row.count;
}

// UUID v7 ids sort by creation time, so the id alone is the keyset.
export async function loginRequestPage(actor: Actor, { cursor, branchId, limit }: Page) {
	const rows = await db
		.select({
			id: loginRequests.id,
			email: loginRequests.email,
			createdAt: loginRequests.createdAt,
			personId: people.id,
			fullName: people.fullName,
			memberId: people.memberId,
			birthDate: people.birthDate
		})
		.from(loginRequests)
		.innerJoin(people, eq(people.id, loginRequests.personId))
		.where(and(pendingWhere(actor, branchId), cursor ? gt(loginRequests.id, cursor) : undefined))
		.orderBy(loginRequests.id)
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items[limit - 1].id : null };
}

export async function lockLoginRequest(tx: Tx, actor: Actor, id: string) {
	const [row] = await tx
		.select({
			id: loginRequests.id,
			status: loginRequests.status,
			email: loginRequests.email,
			// An account from before, when this person still had an email, has its own language.
			locale: sql<Locale>`coalesce(${accounts.locale}, ${loginRequests.locale})`,
			branchId: loginRequests.branchId,
			personId: people.id,
			homeBranchId: people.homeBranchId,
			personEmail: people.email,
			personDeletedAt: people.deletedAt
		})
		.from(loginRequests)
		.innerJoin(people, eq(people.id, loginRequests.personId))
		.leftJoin(accounts, eq(accounts.personId, people.id))
		.where(and(eq(loginRequests.id, id), inScope(actor)))
		.for('update', { of: loginRequests });
	return row;
}

type Decision = {
	status: 'approved' | 'declined';
	decidedByPersonId: string;
	declineReason?: string;
};

export function markLoginDecided(tx: Tx, id: string, decision: Decision) {
	return tx
		.update(loginRequests)
		.set({ ...decision, decidedAt: new Date() })
		.where(eq(loginRequests.id, id));
}
