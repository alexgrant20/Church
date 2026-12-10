import { and, count, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import {
	attendances,
	branches,
	people,
	preCheckIns,
	serviceBranches,
	services
} from '../../../db/schema';
import { personRows } from '../search-repository';

export function attendanceByHomeBranch(id: string) {
	return db
		.select({
			branchId: branches.id,
			branchName: branches.name,
			count: count(attendances.id)
		})
		.from(attendances)
		.innerJoin(people, eq(people.id, attendances.personId))
		.innerJoin(branches, eq(branches.id, people.homeBranchId))
		.where(
			and(
				eq(attendances.serviceId, id),
				isNull(attendances.deletedAt),
				isNull(people.deletedAt),
				isNull(branches.deletedAt)
			)
		)
		.groupBy(branches.id)
		.orderBy(branches.name, branches.id);
}

export function countPreCheckIns(serviceId: string) {
	return db.$count(
		preCheckIns,
		and(eq(preCheckIns.serviceId, serviceId), isNull(preCheckIns.deletedAt))
	);
}

export function nameRows(id: string, date: string, limit: number, cursor?: string) {
	const filter = cursor ? gt(attendances.id, cursor) : isNotNull(attendances.id);
	return personRows(id, date, filter, {
		attendanceId: attendances.id,
		method: attendances.method,
		checkedInAt: attendances.createdAt
	})
		.orderBy(attendances.id)
		.limit(limit);
}

export function writeExpectedWalkIns(tx: Tx, id: string, branchId: string, count: number) {
	return tx
		.update(services)
		.set({ expectedWalkInCount: count, updatedAt: sql`${services.updatedAt}` })
		.where(and(eq(services.id, id), eq(services.branchId, branchId), isNull(services.deletedAt)));
}

export function gridAttendanceCounts(branchId: string, serviceIds: string[]) {
	return db
		.select({
			serviceId: services.id,
			headCount: sql<number>`(count(${attendances.id}) + ${services.walkInCount})::int`
		})
		.from(services)
		.leftJoin(
			serviceBranches,
			and(
				eq(serviceBranches.serviceId, services.id),
				eq(serviceBranches.branchId, branchId),
				isNull(serviceBranches.deletedAt)
			)
		)
		.leftJoin(
			attendances,
			and(eq(attendances.serviceId, services.id), isNull(attendances.deletedAt))
		)
		.where(
			and(
				inArray(services.id, serviceIds),
				isNull(services.deletedAt),
				or(eq(services.branchId, branchId), eq(serviceBranches.branchId, branchId))
			)
		)
		.groupBy(services.id);
}
