import { and, count, eq, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { attendances, branches, households, people, services } from '../../../db/schema';
import type { AttendanceService } from '../service-repository';

function liveRegisterPeople(tx: Tx | typeof db) {
	return tx
		.select({ id: people.id, birthDate: people.birthDate })
		.from(people)
		.innerJoin(households, and(eq(households.id, people.householdId), isNull(households.deletedAt)))
		.innerJoin(branches, and(eq(branches.id, people.homeBranchId), isNull(branches.deletedAt)));
}

export async function findRegisteredBookingPeople(ids: string[]) {
	const rows = await liveRegisterPeople(db).where(
		and(inArray(people.id, ids), isNull(people.deletedAt))
	);
	return rows.map(({ id, birthDate }) => ({ personId: id, birthDate }));
}

export async function registerPeople(tx: Tx, ids: string[]) {
	const rows = await liveRegisterPeople(tx).where(
		and(inArray(people.id, ids), isNull(people.deletedAt))
	);
	return rows.map(({ id }) => id);
}

export async function familyPeople(tx: Tx, householdId: string) {
	const rows = await liveRegisterPeople(tx)
		.where(and(eq(people.householdId, householdId), isNull(people.deletedAt)))
		.orderBy(people.id);
	return rows.map(({ id }) => id);
}

export async function addWalkIns(tx: Tx, id: string, delta: 1 | -1) {
	const next = sql`greatest(${services.walkInCount} + ${delta}, 0)`;
	const [row] = await tx
		.update(services)
		// Door counters are not edits: keeping updated_at stops a walk-in tap from failing a sermon save.
		.set({ walkInCount: next, updatedAt: sql`${services.updatedAt}` })
		.where(and(eq(services.id, id), isNull(services.deletedAt), ne(services.walkInCount, next)))
		.returning({ walkIns: services.walkInCount });
	return row;
}

export function countCheckIns(id: string) {
	return db.$count(attendances, and(eq(attendances.serviceId, id), isNull(attendances.deletedAt)));
}

export async function lastWeekCheckIns(service: AttendanceService, now: Date) {
	if (!service.templateId) return null;
	const elapsed = +now - +service.startsAt;
	const [row] = await db
		.select({ total: count(attendances.id) })
		.from(services)
		.leftJoin(
			attendances,
			and(
				eq(attendances.serviceId, services.id),
				isNull(attendances.deletedAt),
				lte(
					attendances.createdAt,
					sql`${services.startsAt} + ${elapsed} * interval '1 millisecond'`
				)
			)
		)
		.where(
			and(
				eq(services.templateId, service.templateId),
				eq(services.branchId, service.branchId),
				eq(services.status, 'published'),
				isNull(services.deletedAt),
				sql`(${services.startsAt} at time zone ${service.timezone})::date =
				(${service.startsAt.toISOString()}::timestamptz at time zone ${service.timezone})::date - 7`
			)
		)
		.groupBy(services.id)
		.orderBy(services.startsAt, services.id)
		.limit(1);
	return row?.total ?? null;
}
