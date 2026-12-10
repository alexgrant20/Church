import { and, asc, eq, gt, ilike, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { branches, people, roleAssignments, services } from '../../../db/schema';

export type Booking = { personId: string; startsAt: Date; endsAt: Date; exceptServiceId?: string };

function speakerRole() {
	return and(isNull(roleAssignments.deletedAt), ne(roleAssignments.role, 'usher'));
}

export function matchingSpeakers(q: string, limit: number, cursor?: string) {
	const pattern = '%' + q.replace(/[\\%_]/g, (character) => '\\' + character) + '%';
	return db
		.select({ personId: people.id, fullName: people.fullName })
		.from(people)
		.innerJoin(roleAssignments, and(eq(roleAssignments.personId, people.id), speakerRole()))
		.where(
			and(
				isNull(people.deletedAt),
				ilike(people.fullName, pattern),
				cursor ? gt(people.id, cursor) : undefined
			)
		)
		.groupBy(people.id)
		.orderBy(asc(people.id))
		.limit(limit + 1);
}

export function speakerRoles(ids: string[]) {
	return db
		.select({
			personId: roleAssignments.personId,
			role: roleAssignments.role,
			branchName: branches.name
		})
		.from(roleAssignments)
		.leftJoin(branches, eq(branches.id, roleAssignments.branchId))
		.where(and(inArray(roleAssignments.personId, ids), speakerRole()))
		.orderBy(roleAssignments.role, branches.name);
}

export async function hasStaffRole(tx: Tx, personId: string) {
	const [role] = await tx
		.select({ id: roleAssignments.id })
		.from(roleAssignments)
		.innerJoin(people, and(eq(people.id, roleAssignments.personId), isNull(people.deletedAt)))
		.where(and(eq(roleAssignments.personId, personId), speakerRole()))
		.limit(1);
	return Boolean(role);
}

export async function lockBooking(tx: Tx, personId: string) {
	// Serialize competing app bookings so the advisory pre-check sees the winner.
	await tx.execute(
		sql`select pg_advisory_xact_lock(hashtextextended(${'schedule:' + personId}, 0))`
	);
}

export async function findClash(
	{ personId, startsAt, endsAt, exceptServiceId }: Booking,
	conn: Tx | typeof db = db
) {
	const [row] = await conn
		.select({
			branchName: branches.name,
			serviceName: services.name,
			timezone: branches.timezone,
			startsAt: services.startsAt,
			endsAt: services.endsAt
		})
		.from(services)
		.innerJoin(branches, eq(branches.id, services.branchId))
		.where(
			and(
				eq(services.speakerPersonId, personId),
				isNull(services.deletedAt),
				lt(services.startsAt, endsAt),
				gt(services.endsAt, startsAt),
				exceptServiceId ? ne(services.id, exceptServiceId) : undefined
			)
		)
		.orderBy(services.startsAt, services.id)
		.limit(1);
	if (!row) return undefined;
	return { ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() };
}

export function speakerEmails(tx: Tx, personIds: string[]) {
	return tx
		.select({ id: people.id, email: people.email })
		.from(people)
		.where(and(inArray(people.id, personIds), isNull(people.deletedAt)));
}
