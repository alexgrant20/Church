import { and, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/server/db/client';
import { people, personRelationships } from '$lib/server/db/schema';

// A recursive CTE: the depth of a family is unknown, so no fixed set of joins can walk it.
// No ORDER BY on purpose: Postgres emits the CTE one link-distance at a time and stops at the
// LIMIT, so the closest relatives come first and only about `limit` people are read.
// shortcut: relies on Postgres emitting a recursive CTE level by level; if a Postgres upgrade
// breaks the closest-first test, switch to one inArray query per level.
export const familyIdsQuery = (rootId: string, limit: number) => sql`
	with recursive family(id) as (
		select ${rootId}::uuid
		union
		select p.id
		from family f
		join person_relationships r
			on (r.person_id = f.id or r.related_person_id = f.id) and r.deleted_at is null
		join people p
			on p.id = case when r.person_id = f.id then r.related_person_id else r.person_id end
			and p.deleted_at is null
	)
	select id from family limit ${limit}`;

// Right after a bulk import the planner has no stats and can pick a plan that walks the whole
// table per family level; the timeout stops such a tree open instead of letting it hold a
// connection for minutes.
export const planGuards = sql`select set_config('statement_timeout', '2s', true)`;

export async function connectedFamilyIds(rootId: string, limit: number): Promise<string[]> {
	const rows = await db.transaction(async (tx) => {
		await tx.execute(planGuards);
		return tx.execute<{ id: string }>(familyIdsQuery(rootId, limit));
	});
	return rows.map((r) => r.id);
}

export function treePeople(ids: string[]) {
	return db
		.select({
			id: people.id,
			fullName: people.fullName,
			memberCode: people.memberCode,
			isMember: people.isMember,
			birthDate: people.birthDate,
			deceasedOn: people.deceasedOn,
			homeBranchId: people.homeBranchId,
			householdId: people.householdId
		})
		.from(people)
		.where(and(inArray(people.id, ids), isNull(people.deletedAt)));
}

export function treeLinks(ids: string[]) {
	const r = personRelationships;
	return db
		.select({
			kind: r.kind,
			personId: r.personId,
			relatedPersonId: r.relatedPersonId,
			endedOn: r.endedOn
		})
		.from(r)
		.where(and(inArray(r.personId, ids), inArray(r.relatedPersonId, ids), isNull(r.deletedAt)));
}
