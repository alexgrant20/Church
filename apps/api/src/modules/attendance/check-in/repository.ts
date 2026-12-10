import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, type Tx } from '../../../db/client';
import { attendances, branches, households, people } from '../../../db/schema';

const member = alias(people, 'signed_in_member');

export async function memberBranchId(personId: string) {
	const [row] = await db
		.select({ branchId: people.homeBranchId })
		.from(people)
		.innerJoin(branches, and(eq(branches.id, people.homeBranchId), isNull(branches.deletedAt)))
		.where(and(eq(people.id, personId), isNull(people.deletedAt)));
	return row?.branchId;
}

export function memberHousehold(personId: string, serviceId: string, tx?: Tx) {
	return (tx ?? db)
		.select({
			personId: people.id,
			fullName: people.fullName,
			nickname: people.nickname,
			checkedIn: isNotNull(attendances.id).mapWith(Boolean).as('checked_in')
		})
		.from(member)
		.innerJoin(households, and(eq(households.id, member.householdId), isNull(households.deletedAt)))
		.innerJoin(people, and(eq(people.householdId, households.id), isNull(people.deletedAt)))
		.leftJoin(
			attendances,
			and(
				eq(attendances.personId, people.id),
				eq(attendances.serviceId, serviceId),
				isNull(attendances.deletedAt)
			)
		)
		.where(and(eq(member.id, personId), isNull(member.deletedAt)))
		.orderBy(people.fullName, people.id);
}

export function insertAttendances(
	tx: Tx,
	serviceId: string,
	personIds: string[],
	checkedInByPersonId: string,
	method: typeof attendances.$inferInsert.method
) {
	// A consistent insert order avoids deadlocks between overlapping groups.
	return tx
		.insert(attendances)
		.values(
			[...personIds].sort().map((personId) => ({
				serviceId,
				personId,
				method,
				checkedInByPersonId,
				createdAt: sql`clock_timestamp()`
			}))
		)
		.onConflictDoNothing()
		.returning({ id: attendances.id, personId: attendances.personId });
}

export async function removeAttendance(
	tx: Tx,
	serviceId: string,
	personId: string,
	deletedAt: Date
) {
	const [row] = await tx
		.update(attendances)
		.set({ deletedAt })
		.where(
			and(
				eq(attendances.serviceId, serviceId),
				eq(attendances.personId, personId),
				isNull(attendances.deletedAt)
			)
		)
		.returning({ id: attendances.id });
	return row;
}
