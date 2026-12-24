import { and, eq, gt, inArray, isNull } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { loginRequests, people } from '../../db/schema';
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
		.where(
			and(
				inScope(actor),
				eq(loginRequests.status, 'pending'),
				// A request is moot once the person is removed or has an email.
				isNull(people.deletedAt),
				isNull(people.email),
				branchId ? eq(loginRequests.branchId, branchId) : undefined,
				cursor ? gt(loginRequests.id, cursor) : undefined
			)
		)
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
			locale: loginRequests.locale,
			branchId: loginRequests.branchId,
			personId: people.id,
			homeBranchId: people.homeBranchId,
			personEmail: people.email,
			personDeletedAt: people.deletedAt
		})
		.from(loginRequests)
		.innerJoin(people, eq(people.id, loginRequests.personId))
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
