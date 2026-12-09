import { and, asc, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { branches, services } from '../../../db/schema';
import type { Actor } from '../../scope/actor';
import { writableBranches } from '../branch-repository';

export async function readSermon(actor: Actor, id: string) {
	const writable = writableBranches(actor, services.branchId);
	const [result] = await db
		.select({
			id: services.id,
			name: services.name,
			startsAt: services.startsAt,
			endsAt: services.endsAt,
			branchName: branches.name,
			branchTimezone: branches.timezone,
			status: services.status,
			sermonTitle: services.sermonTitle,
			biblePassage: services.biblePassage,
			summary: services.summary,
			updatedAt: services.updatedAt
		})
		.from(services)
		.innerJoin(branches, eq(branches.id, services.branchId))
		.where(
			and(
				eq(services.id, id),
				isNull(services.deletedAt),
				isNull(branches.deletedAt),
				writable && or(writable, eq(services.speakerPersonId, actor.personId))
			)
		);
	return result;
}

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
