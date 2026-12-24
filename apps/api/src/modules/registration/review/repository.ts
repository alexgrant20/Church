import type { StoredRegistrationIdentity } from '@grii/shared';
import { and, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { branches, identityType, people, registrations } from '../../../db/schema';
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

// The list and the count share this, so the number always matches what the page shows.
function pendingWhere(actor: Actor, branchId?: string) {
	return and(
		inScope(actor),
		eq(registrations.status, 'pending'),
		branchId ? eq(registrations.branchId, branchId) : undefined
	);
}

export function countPendingRegistrations(actor: Actor, branchId?: string) {
	return db.$count(registrations, pendingWhere(actor, branchId));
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
		.where(and(pendingWhere(actor, branchId), cursor ? gt(registrations.id, cursor) : undefined))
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

export function findByIdentity(identities: StoredRegistrationIdentity[], tx?: Tx) {
	if (!identities.length) return Promise.resolve([]);
	const pairs = identityType.enumValues.map((type) => {
		const hashes = identities
			.filter((identity) => identity.type === type)
			.map(({ hash }) => Buffer.from(hash, 'hex'));
		return and(eq(people.identityType, type), inArray(people.identityHash, hashes));
	});
	return (tx ?? db)
		.select({
			identityHash: people.identityHash,
			homeBranchId: people.homeBranchId,
			branchName: branches.name,
			person: {
				id: people.id,
				memberId: people.memberId,
				fullName: people.fullName,
				nickname: people.nickname,
				sex: people.sex,
				birthDate: people.birthDate,
				phone: people.phone,
				email: people.email,
				identityType: people.identityType,
				identityMasked: people.identityMasked,
				addressLine: people.addressLine,
				countryCode: people.countryCode,
				provinceCode: people.provinceCode,
				cityCode: people.cityCode,
				provinceName: people.provinceName,
				cityName: people.cityName,
				householdRelation: people.householdRelation,
				householdId: people.householdId,
				updatedAt: people.updatedAt
			}
		})
		.from(people)
		.innerJoin(branches, eq(branches.id, people.homeBranchId))
		.where(and(isNull(people.deletedAt), or(...pairs)));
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
