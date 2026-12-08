import { historyQuery, listQuery, personParams, personUpdateInput } from '@grii/shared';
import { ConflictError, NotFoundError } from '../../errors';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { listHistory } from '../audit/service';
import { assertCitiesExist } from '../location/service';
import type { Actor } from '../scope/actor';
import { peoplePage } from './list/list-repository';
import { findPerson, householdMembers, inTransaction, updatePersonFields } from './repository';

export { removePerson } from './household/removal-service';

export async function listPeople(actor: Actor, query: unknown = {}) {
	return peoplePage(actor, listQuery.parse(query));
}

async function loadPerson(actor: Actor, id: string) {
	personParams.parse({ id });
	const person = await findPerson(actor, id);
	if (!person) throw new NotFoundError();
	return person;
}

export async function getPerson(actor: Actor, id: string) {
	const person = await loadPerson(actor, id);
	return { ...person, householdMembers: await householdMembers(actor, person.householdId) };
}

export async function personHistory(actor: Actor, id: string, cursor: string | null = null) {
	historyQuery.parse({ cursor: cursor ?? undefined });
	await loadPerson(actor, id);
	return listHistory(actor, 'person', id, cursor);
}

export async function updatePerson(actor: Actor, id: string, input: unknown) {
	personParams.parse({ id });
	const { updatedAt, ...fields } = personUpdateInput.parse(input);
	return inTransaction(async (tx) => {
		const before = await findPerson(actor, id, tx);
		if (!before) throw new NotFoundError();
		const version = new Date(updatedAt);
		if (before.updatedAt.getTime() !== version.getTime()) throw new ConflictError();
		const diff = diffChanges(before, fields);
		if (!Object.keys(diff).length) return before;
		await assertCitiesExist(tx, [fields]);
		const person = await updatePersonFields(tx, actor, id, version, fields);
		if (!person) throw new ConflictError();
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'person.updated',
			entityType: 'person',
			entityId: id,
			branchId: person.homeBranchId,
			diff
		});
		return { ...person, branchName: before.branchName };
	});
}
