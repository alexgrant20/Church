import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { accounts, branches, people, roleAssignments } from '../../db/schema';
import { livePeople } from '../person/repository';
import type { Actor } from '../scope/actor';
import { liveRoles } from './repository';

type StaffRole = Pick<typeof roleAssignments.$inferSelect, 'id' | 'role' | 'branchId'> & {
	branchCode: string | null;
};

export async function staffPage(actor: Actor, cursor: string | undefined, limit: number) {
	const rows = await db
		.select({
			personId: people.id,
			fullName: people.fullName,
			email: accounts.email,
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
		.groupBy(people.id, accounts.email)
		.orderBy(people.id)
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items[limit - 1].personId : null };
}
