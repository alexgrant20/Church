import type { PersonInput } from '@grii/shared';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import postgres from 'postgres';
import { db, type Tx } from '../../db/client';
import { branches, people } from '../../db/schema';
import { ValidationError } from '../../errors';
import type { Actor } from '../scope/actor';
import { assertBranchInScope, getAccessibleBranchIds } from '../scope/scope';

const personFields = {
	id: people.id,
	fullName: people.fullName,
	nickname: people.nickname,
	sex: people.sex,
	birthDate: people.birthDate,
	phone: people.phone,
	email: people.email,
	addressLine: people.addressLine,
	city: people.city,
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

export async function inTransaction<T>(work: (tx: Tx) => Promise<T>) {
	try {
		return await db.transaction(work);
	} catch (error) {
		const cause = error instanceof Error ? error.cause : undefined;
		if (
			cause instanceof postgres.PostgresError &&
			cause.code === '23505' &&
			cause.constraint_name === 'people_one_head_per_household'
		) {
			throw new ValidationError({ householdRelation: 'error_head_exists' });
		}
		throw error;
	}
}

export async function findPerson(actor: Actor, id: string, tx?: Tx) {
	const query = (tx ?? db)
		.select({ ...personFields, branchName: branches.name })
		.from(people)
		.innerJoin(branches, eq(branches.id, people.homeBranchId))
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
