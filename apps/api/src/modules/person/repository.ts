import type { PersonInput } from '@grii/shared';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import postgres from 'postgres';
import { db, type Tx } from '../../db/client';
import { branches, cities, people, provinces } from '../../db/schema';
import { ValidationError } from '../../errors';
import type { Actor } from '../scope/actor';
import { assertBranchInScope, getAccessibleBranchIds } from '../scope/scope';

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

export function livePeople(actor: Actor) {
	const ids = getAccessibleBranchIds(actor);
	return and(
		isNull(people.deletedAt),
		ids === 'all' ? undefined : inArray(people.homeBranchId, ids)
	);
}

const uniqueFieldErrors: Record<string, Record<string, string>> = {
	people_one_head_per_household: { householdRelation: 'error_head_exists' },
	// The reply never names the person who holds the number.
	people_identity_live: { identityNumber: 'error_identity_unavailable' },
	people_email_live: { email: 'error_email_taken' }
};

export async function inTransaction<T>(work: (tx: Tx) => Promise<T>) {
	try {
		return await db.transaction(work);
	} catch (error) {
		const cause = error instanceof Error ? error.cause : undefined;
		if (
			cause instanceof postgres.PostgresError &&
			cause.code === '23505' &&
			cause.constraint_name in uniqueFieldErrors
		) {
			throw new ValidationError(uniqueFieldErrors[cause.constraint_name]);
		}
		throw error;
	}
}

export async function findPerson(actor: Actor, id: string, tx?: Tx) {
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
		.where(and(eq(people.id, id), livePeople(actor)));
	const [row] = await (tx ? query.for('no key update', { of: people }) : query);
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
		.where(and(eq(people.householdId, id), livePeople(actor)))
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
