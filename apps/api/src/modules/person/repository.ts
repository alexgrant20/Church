import type { PersonInput } from '@grii/shared';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { branches, cities, people, provinces } from '../../db/schema';
import type { Actor } from '../scope/actor';
import { assertBranchInScope, getAccessibleBranchIds, getReadableBranchIds } from '../scope/scope';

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

export async function findPerson(actor: Actor, id: string, scope: 'read' | 'write', tx?: Tx) {
	const query = (tx ?? db)
		.select({
			...personFields,
			branchName: branches.name,
			cityLabel: sql<string>`coalesce(${cities.name}, ${people.cityName})`,
			provinceLabel: sql<string | null>`coalesce(${provinces.name}, ${people.provinceName})`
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

export function householdMembers(actor: Actor, id: string) {
	return db
		.select({
			id: people.id,
			fullName: people.fullName,
			householdRelation: people.householdRelation,
			birthDate: people.birthDate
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
	members: PersonInput[]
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
	fields: Partial<PersonInput>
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
