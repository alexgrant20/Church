import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { branches, cities, people, provinces } from '../../db/schema';
import type { Actor } from '../scope/actor';
import { assertBranchInScope, getAccessibleBranchIds, getReadableBranchIds } from '../scope/scope';
import type { StoredPersonFields } from './identity';

export { inTransaction } from '../../db/client';

const personFields = {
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
	homeBranchId: people.homeBranchId,
	updatedAt: people.updatedAt
};

function livePeopleIn(ids: 'all' | string[]) {
	return and(
		isNull(people.deletedAt),
		ids === 'all' ? undefined : inArray(people.homeBranchId, ids)
	);
}

export function livePeople(actor: Actor) {
	return livePeopleIn(getAccessibleBranchIds(actor));
}

// Pastors need to read their serving branch while the register stays under branch admin control.
export function readablePeople(actor: Actor) {
	return livePeopleIn(getReadableBranchIds(actor));
}

async function findPersonRow(actor: Actor, id: string, scope: 'read' | 'write', tx?: Tx) {
	const query = (tx ?? db)
		.select({
			person: {
				...personFields,
				branchName: branches.name,
				cityLabel: sql<string>`coalesce(${cities.name}, ${people.cityName})`,
				provinceLabel: sql<string | null>`coalesce(${provinces.name}, ${people.provinceName})`
			},
			identityHash: scope === 'write' ? people.identityHash : sql<null>`null`
		})
		.from(people)
		.innerJoin(branches, eq(branches.id, people.homeBranchId))
		.leftJoin(cities, eq(cities.code, people.cityCode))
		.leftJoin(provinces, eq(provinces.code, people.provinceCode))
		.where(and(eq(people.id, id), scope === 'write' ? livePeople(actor) : readablePeople(actor)));
	const [row] = await (tx && scope === 'write'
		? query.for('no key update', { of: people })
		: query);
	return row;
}

export async function findPerson(actor: Actor, id: string, scope: 'read' | 'write', tx?: Tx) {
	return (await findPersonRow(actor, id, scope, tx))?.person;
}

export function findPersonForUpdate(tx: Tx, actor: Actor, id: string) {
	return findPersonRow(actor, id, 'write', tx);
}

export function householdMembers(actor: Actor, id: string) {
	return db
		.select({
			id: people.id,
			fullName: people.fullName,
			householdRelation: people.householdRelation,
			birthDate: people.birthDate,
			identityType: people.identityType,
			identityMasked: people.identityMasked
		})
		.from(people)
		.where(and(eq(people.householdId, id), readablePeople(actor)))
		.orderBy(people.fullName, people.id);
}

export function insertPeople(
	tx: Tx,
	actor: Actor,
	homeBranchId: string,
	householdId: string,
	members: StoredPersonFields[]
) {
	assertBranchInScope(actor, homeBranchId);
	return tx
		.insert(people)
		.values(members.map((member) => ({ ...member, householdId, homeBranchId })))
		.returning(personFields);
}

export async function updatePersonFields(
	tx: Tx,
	actor: Actor,
	id: string,
	version: Date,
	fields: Partial<StoredPersonFields>
) {
	const [row] = await tx
		.update(people)
		.set(fields)
		.where(and(eq(people.id, id), livePeople(actor), eq(people.updatedAt, version)))
		.returning(personFields);
	return row;
}

export async function setEmail(tx: Tx, id: string, email: string) {
	await tx.update(people).set({ email }).where(eq(people.id, id));
}
