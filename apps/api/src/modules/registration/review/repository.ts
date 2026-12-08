import { and, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { branches, people, registrations } from '../../../db/schema';
import type { Actor } from '../../scope/actor';
import { getAccessibleBranchIds } from '../../scope/scope';

type Page = { cursor?: string; branchId?: string; limit: number };

function inScope(actor: Actor) {
	const ids = getAccessibleBranchIds(actor);
	return and(
		isNull(registrations.deletedAt),
		ids === 'all' ? undefined : inArray(registrations.branchId, ids)
	);
}

// UUID v7 ids sort by creation time, so the id alone is the keyset.
export async function pendingPage(actor: Actor, { cursor, branchId, limit }: Page) {
	const rows = await db
		.select({
			id: registrations.id,
			kind: registrations.kind,
			createdAt: registrations.createdAt,
			registrantName: sql<string>`jsonb_path_query_first(${registrations.payload}, '$.people[*] ? (@.isRegistrant == true).fullName') #>> '{}'`,
			peopleCount: sql<number>`jsonb_array_length(${registrations.payload} -> 'people')`
		})
		.from(registrations)
		.where(
			and(
				inScope(actor),
				eq(registrations.status, 'pending'),
				branchId ? eq(registrations.branchId, branchId) : undefined,
				cursor ? gt(registrations.id, cursor) : undefined
			)
		)
		.orderBy(registrations.id)
		.limit(limit + 1);
	const items = rows.slice(0, limit);
	return { items, nextCursor: rows.length > limit ? items[limit - 1].id : null };
}

export async function findRegistration(actor: Actor, id: string, tx?: Tx) {
	const query = (tx ?? db)
		.select()
		.from(registrations)
		.where(and(eq(registrations.id, id), inScope(actor)));
	const [row] = await (tx ? query.for('update') : query);
	return row;
}

type Decision = {
	status: 'approved' | 'declined';
	decidedByPersonId: string;
	householdId?: string;
	declineReason?: string;
};

export function markDecided(tx: Tx, id: string, decision: Decision) {
	return tx
		.update(registrations)
		.set({ ...decision, decidedAt: new Date() })
		.where(eq(registrations.id, id));
}

type Pair = { identityType: 'nik' | 'passport'; identityNumber: string };

export function findByIdentity(pairs: Pair[], tx?: Tx) {
	if (!pairs.length) return Promise.resolve([]);
	const wanted = pairs.map(
		(pair) =>
			sql`(${people.identityType} = ${pair.identityType} and ${people.identityNumber} = ${pair.identityNumber})`
	);
	return (tx ?? db)
		.select({
			id: people.id,
			memberId: people.memberId,
			fullName: people.fullName,
			nickname: people.nickname,
			sex: people.sex,
			birthDate: people.birthDate,
			phone: people.phone,
			email: people.email,
			identityType: people.identityType,
			identityNumber: people.identityNumber,
			addressLine: people.addressLine,
			countryCode: people.countryCode,
			provinceCode: people.provinceCode,
			cityCode: people.cityCode,
			provinceName: people.provinceName,
			cityName: people.cityName,
			householdRelation: people.householdRelation,
			householdId: people.householdId,
			homeBranchId: people.homeBranchId,
			updatedAt: people.updatedAt,
			branchName: branches.name
		})
		.from(people)
		.innerJoin(branches, eq(branches.id, people.homeBranchId))
		.where(and(isNull(people.deletedAt), or(...wanted)));
}

export async function findTakenEmails(emails: string[], tx?: Tx) {
	if (!emails.length) return new Set<string>();
	const rows = await (tx ?? db)
		.select({ email: people.email })
		.from(people)
		.where(and(isNull(people.deletedAt), inArray(people.email, emails)));
	return new Set(rows.map((row) => row.email!));
}

export async function findHouseholdsWithHead(householdIds: string[], tx?: Tx) {
	if (!householdIds.length) return new Set<string>();
	const rows = await (tx ?? db)
		.select({ householdId: people.householdId })
		.from(people)
		.where(
			and(
				isNull(people.deletedAt),
				eq(people.householdRelation, 'head'),
				inArray(people.householdId, householdIds)
			)
		);
	return new Set(rows.map((row) => row.householdId));
}
