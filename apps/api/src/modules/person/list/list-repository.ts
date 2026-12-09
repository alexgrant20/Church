import { and, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { branches, cities, people } from '../../../db/schema';
import type { Actor } from '../../scope/actor';
import { readablePeople } from '../repository';

type PageQuery = { q?: string; branchId?: string; cursor?: [string, string]; limit: number };

export async function peoplePage(actor: Actor, { q, branchId, cursor, limit }: PageQuery) {
	const pattern = q && '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
	const rows = await db
		.select({
			id: people.id,
			memberId: people.memberId,
			fullName: people.fullName,
			nickname: people.nickname,
			sex: people.sex,
			birthDate: people.birthDate,
			city: sql<string>`coalesce(${cities.name}, ${people.cityName})`,
			householdRelation: people.householdRelation,
			branchName: branches.name
		})
		.from(people)
		.innerJoin(branches, eq(branches.id, people.homeBranchId))
		.leftJoin(cities, eq(cities.code, people.cityCode))
		.where(
			and(
				readablePeople(actor),
				branchId ? eq(people.homeBranchId, branchId) : undefined,
				pattern ? or(ilike(people.fullName, pattern), ilike(people.nickname, pattern)) : undefined,
				cursor
					? sql`(${people.fullName}, ${people.id}) > (${cursor[0]}, ${cursor[1]}::uuid)`
					: undefined
			)
		)
		.orderBy(people.fullName, people.id)
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	const nextCursor =
		rows.length > limit && last
			? Buffer.from(JSON.stringify([last.fullName, last.id])).toString('base64url')
			: null;
	return { items, nextCursor };
}
