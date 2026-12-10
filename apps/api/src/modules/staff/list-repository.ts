import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, branches, people, roleAssignments } from '../../db/schema';
import { livePeople } from '../person/repository';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';
import { liveRoles } from './repository';

type StaffRole = Pick<typeof roleAssignments.$inferSelect, 'id' | 'role' | 'branchId'> & {
	branchCode: string | null;
};

export async function staffPage(actor: Actor, cursor: string | undefined, limit: number) {
	const rows = await db
		.select({
			personId: people.id,
			fullName: people.fullName,
			email: people.email,
			roles: sql<StaffRole[]>`jsonb_agg(jsonb_build_object(
			'id', ${roleAssignments.id}, 'role', ${roleAssignments.role},
			'branchId', ${roleAssignments.branchId}, 'branchCode', ${branches.code}
		) order by ${roleAssignments.id})`
		})
		.from(people)
		.innerJoin(accounts, eq(accounts.personId, people.id))
		.innerJoin(roleAssignments, eq(roleAssignments.personId, people.id))
		.leftJoin(branches, eq(branches.id, roleAssignments.branchId))
		.where(
			and(
				livePeople(actor),
				liveRoles(actor),
				isNull(branches.deletedAt),
				cursor ? gt(people.id, cursor) : undefined
			)
		)
		.groupBy(people.id)
		.orderBy(people.id)
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items[limit - 1].personId : null };
}

export async function usherPage(
	actor: Actor,
	branchId: string,
	cursor: string | undefined,
	limit: number
) {
	const rows = await db
		.select({
			roleId: roleAssignments.id,
			personId: people.id,
			fullName: people.fullName,
			memberId: people.memberId,
			email: people.email,
			homeBranchId: people.homeBranchId,
			grantedAt: roleAssignments.createdAt
		})
		.from(roleAssignments)
		.innerJoin(people, eq(people.id, roleAssignments.personId))
		.innerJoin(branches, eq(branches.id, roleAssignments.branchId))
		.where(
			and(
				liveRoles(actor),
				eq(roleAssignments.branchId, branchId),
				eq(roleAssignments.role, 'usher'),
				isNull(people.deletedAt),
				isNull(branches.deletedAt),
				cursor ? gt(roleAssignments.id, cursor) : undefined
			)
		)
		.orderBy(roleAssignments.id)
		.limit(limit + 1);
	const scope = getAccessibleBranchIds(actor);
	// An usher from another branch keeps their contact details with their own branch.
	const items = rows.slice(0, limit).map(({ homeBranchId, email, ...row }) => ({
		...row,
		email: scope === 'all' || scope.includes(homeBranchId) ? email : null
	}));
	return { items, nextCursor: rows.length > limit ? items[limit - 1].roleId : null };
}
