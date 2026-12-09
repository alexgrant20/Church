import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { branches, services } from '../../../db/schema';
import type { Actor } from '../../scope/actor';

type Cursor = [string, string];

export function speakerServices(
	actor: Actor,
	when: 'upcoming' | 'past',
	limit: number,
	cursor?: Cursor
) {
	const upcoming = when === 'upcoming';
	const order = upcoming ? asc : desc;
	const operator = upcoming ? sql`>` : sql`<`;
	return db
		.select({
			id: services.id,
			name: services.name,
			startsAt: services.startsAt,
			endsAt: services.endsAt,
			branchName: branches.name,
			branchTimezone: branches.timezone,
			status: services.status,
			hasSummary: sql<boolean>`coalesce(${services.summary} <> '', false)`,
			updatedAt: services.updatedAt
		})
		.from(services)
		.innerJoin(branches, eq(branches.id, services.branchId))
		.where(
			and(
				eq(services.speakerPersonId, actor.personId),
				isNull(services.deletedAt),
				isNull(branches.deletedAt),
				upcoming ? sql`${services.startsAt} >= now()` : sql`${services.startsAt} < now()`,
				cursor
					? sql`(${services.startsAt}, ${services.id}) ${operator} (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
					: undefined
			)
		)
		.orderBy(order(services.startsAt), order(services.id))
		.limit(limit + 1);
}
