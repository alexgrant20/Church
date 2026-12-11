import { and, count, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias, type SelectedFields } from 'drizzle-orm/pg-core';
import { db } from '../../db/client';
import { attendances, branches, households, people } from '../../db/schema';
import type { AttendanceService } from './service-repository';

const head = alias(people, 'household_head');
const member = alias(people, 'household_member');

export function personRows<T extends SelectedFields>(
	serviceId: string | null,
	date: string,
	filter: SQL | undefined,
	extra: T
) {
	return db
		.select({
			personId: people.id,
			fullName: people.fullName,
			nickname: people.nickname,
			memberId: people.memberId,
			homeBranchName: branches.name,
			householdId: households.id,
			householdName: head.fullName,
			householdSize: count(member.id),
			age: sql<number>`extract(year from age(${date}::date, ${people.birthDate}))::int`,
			checkedIn: isNotNull(attendances.id).mapWith(Boolean),
			...extra
		})
		.from(people)
		.innerJoin(branches, and(eq(branches.id, people.homeBranchId), isNull(branches.deletedAt)))
		.innerJoin(households, and(eq(households.id, people.householdId), isNull(households.deletedAt)))
		.leftJoin(
			head,
			and(
				eq(head.householdId, households.id),
				eq(head.householdRelation, 'head'),
				isNull(head.deletedAt)
			)
		)
		.leftJoin(member, and(eq(member.householdId, households.id), isNull(member.deletedAt)))
		.leftJoin(
			attendances,
			and(
				eq(attendances.personId, people.id),
				serviceId === null ? sql`false` : eq(attendances.serviceId, serviceId),
				isNull(attendances.deletedAt)
			)
		)
		.where(and(isNull(people.deletedAt), filter))
		.groupBy(people.id, branches.id, households.id, head.id, attendances.id);
}

export const searchPageSize = 20;
export type SearchCursor = [0 | 1, string, string];

export function searchPeopleRows(
	service: Pick<AttendanceService, 'branchId'> & { id: string | null },
	date: string,
	q: string,
	memberId: string | undefined,
	cursor?: SearchCursor
) {
	const rank = sql<0 | 1>`case when ${people.homeBranchId} = ${service.branchId} then 0 else 1 end`;
	const pattern = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
	const query = memberId
		? eq(people.memberId, memberId)
		: or(ilike(people.fullName, pattern), ilike(people.nickname, pattern));
	const after = cursor
		? sql`(${rank}, ${people.fullName}, ${people.id}) > (${cursor[0]}, ${cursor[1]}, ${cursor[2]}::uuid)`
		: undefined;
	return personRows(service.id, date, and(query, after), { rank })
		.orderBy(rank, people.fullName, people.id)
		.limit(searchPageSize + 1);
}
