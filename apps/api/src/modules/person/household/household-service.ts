import { householdInput, personInput, personParams } from '@grii/shared';
import type { Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { createdDiff } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import { assertCitiesExist } from '../../location/service';
import type { Actor } from '../../scope/actor';
import { assertBranchInScope } from '../../scope/scope';
import { insertHousehold, lockHousehold } from './household-repository';
import { insertPeople, inTransaction } from '../repository';
import { sealPersonFields, type StoredPersonFields } from '../identity';

export { removeHousehold } from './removal-service';
// Approvals lock a household before adding to it, so they serialize with removals.
export { lockHousehold };

export async function addMembers(
	tx: Tx,
	actor: Actor,
	householdId: string,
	branchId: string,
	members: StoredPersonFields[]
) {
	await assertCitiesExist(tx, members);
	const people = await insertPeople(tx, actor, branchId, householdId, members);
	await recordAudit(
		tx,
		people.map(({ id, ...person }) => ({
			actorPersonId: actor.personId,
			action: 'person.created',
			entityType: 'person',
			entityId: id,
			branchId,
			diff: createdDiff(person)
		}))
	);
	return people;
}

export async function startHousehold(tx: Tx, actor: Actor, branchId: string) {
	const household = await insertHousehold(tx, actor, branchId);
	if (!household) throw new NotFoundError();
	await recordAudit(tx, {
		actorPersonId: actor.personId,
		action: 'household.created',
		entityType: 'household',
		entityId: household.id,
		branchId,
		diff: {}
	});
	return household;
}

export async function createHousehold(actor: Actor, input: unknown) {
	const { branchId, people } = householdInput.parse(input);
	assertBranchInScope(actor, branchId);
	return inTransaction(async (tx) => {
		const household = await startHousehold(tx, actor, branchId);
		return {
			id: household.id,
			people: await addMembers(tx, actor, household.id, branchId, people.map(sealPersonFields))
		};
	});
}

export async function addPerson(actor: Actor, householdId: string, input: unknown) {
	personParams.parse({ id: householdId });
	const member = personInput.parse(input);
	return inTransaction(async (tx) => {
		const household = await lockHousehold(tx, actor, { householdId });
		if (!household) throw new NotFoundError();
		const [person] = await addMembers(tx, actor, householdId, household.branchId, [
			sealPersonFields(member)
		]);
		return person;
	});
}
