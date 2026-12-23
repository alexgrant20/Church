import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import { branches, households, people, roleAssignments } from '../../../db/schema';
import type { Actor } from '../../scope/actor';
import { assertBranchInScope } from '../../scope/scope';
import { livePeople } from '../repository';

export async function insertHousehold(tx: Tx, actor: Actor, branchId: string) {
	assertBranchInScope(actor, branchId);
	const [branch] = await tx
		.select({ id: branches.id })
		.from(branches)
		.where(and(eq(branches.id, branchId), isNull(branches.deletedAt)))
		.for('share');
	if (!branch) return;
	const [household] = await tx.insert(households).values({}).returning({ id: households.id });
	return household;
}

type Target = { personId: string } | { householdId: string };

export async function lockHousehold(tx: Tx, actor: Actor, target: Target) {
	const match =
		'personId' in target ? eq(people.id, target.personId) : eq(households.id, target.householdId);
	// Additions and removals serialize on the household, including when only one live member remains.
	const [row] = await tx
		.select({ id: households.id, branchId: people.homeBranchId })
		.from(households)
		.innerJoin(people, eq(people.householdId, households.id))
		.where(and(match, isNull(households.deletedAt), livePeople(actor)))
		.limit(1)
		.for('no key update', { of: households });
	return row;
}

export async function removalTargets(tx: Tx, actor: Actor, householdId: string, personId?: string) {
	return tx
		.select({ id: people.id })
		.from(people)
		.where(
			and(
				eq(people.householdId, householdId),
				personId ? eq(people.id, personId) : undefined,
				livePeople(actor)
			)
		)
		.for('update');
}

// Unscoped on purpose: a role in any branch protects the person, and the reply is only yes or no.
export async function hasLiveRole(personIds: string[], tx?: Tx) {
	const [row] = await (tx ?? db)
		.select({ id: roleAssignments.id })
		.from(roleAssignments)
		.where(and(inArray(roleAssignments.personId, personIds), isNull(roleAssignments.deletedAt)))
		.limit(1);
	return !!row;
}

export async function hasOtherMember(tx: Tx, actor: Actor, householdId: string, personId: string) {
	const [row] = await tx
		.select({ id: people.id })
		.from(people)
		.where(and(eq(people.householdId, householdId), ne(people.id, personId), livePeople(actor)))
		.limit(1);
	return !!row;
}

export function markHouseholdRemoved(tx: Tx, actor: Actor, id: string, deletedAt: Date) {
	return tx
		.update(households)
		.set({ deletedAt })
		.from(people)
		.where(
			and(
				eq(households.id, id),
				eq(people.householdId, households.id),
				isNull(households.deletedAt),
				livePeople(actor)
			)
		);
}

export function markPeopleRemoved(tx: Tx, actor: Actor, ids: string[], deletedAt: Date) {
	return tx
		.update(people)
		.set({ deletedAt })
		.where(and(inArray(people.id, ids), livePeople(actor)));
}
