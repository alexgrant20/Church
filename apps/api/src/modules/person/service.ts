import { historyQuery, listQuery, personParams, personUpdateInput } from '@grii/shared';
import { ConflictError, ForbiddenError, NotFoundError } from '../../errors';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { listHistory } from '../audit/service';
import { peopleWithPhotos, personPhotoUrl } from '../attachment/service';
import { ensureAccount } from '../account/service';
import { assertCitiesExist } from '../location/service';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';
import { hasLiveRole } from './household/household-repository';
import { peoplePage } from './list/list-repository';
import type { Tx } from '../../db/client';
import { editIdentity } from './identity';
import {
	findPerson,
	findPersonForUpdate,
	householdMembers,
	inTransaction,
	setEmail,
	updatePersonFields
} from './repository';

export { removePerson } from './household/removal-service';

export async function listPeople(actor: Actor, query: unknown = {}) {
	return peoplePage(actor, listQuery.parse(query));
}

async function loadPerson(actor: Actor, id: string) {
	personParams.parse({ id });
	const person = await findPerson(actor, id, 'read');
	if (!person) throw new NotFoundError();
	return person;
}

export async function getPerson(actor: Actor, id: string) {
	const person = await loadPerson(actor, id);
	const members = await householdMembers(actor, person.householdId);
	const photos = await peopleWithPhotos([id, ...members.map((member) => member.id)]);
	return {
		...person,
		photoUrl: photos.has(id) ? personPhotoUrl(id) : null,
		householdMembers: members.map((member) => ({
			...member,
			photoUrl: photos.has(member.id) ? personPhotoUrl(member.id) : null
		}))
	};
}

export async function personHistory(actor: Actor, id: string, cursor: string | null = null) {
	historyQuery.parse({ cursor: cursor ?? undefined });
	await loadPerson(actor, id);
	return listHistory(actor, 'person', id, cursor);
}

// Whoever sets the email can reset the password, and a child's email belongs to the household's
// adults, so either field on a person with a role would hand that role to someone else.
export async function assertMayChangeLogin(
	actor: Actor,
	personId: string,
	field: 'email' | 'birthDate',
	tx?: Tx
) {
	if (getAccessibleBranchIds(actor) !== 'all' && (await hasLiveRole([personId], tx)))
		throw new ForbiddenError({ [field]: 'error_superadmin_only' });
}

export async function updatePerson(actor: Actor, id: string, input: unknown) {
	personParams.parse({ id });
	const { updatedAt, ...fields } = personUpdateInput.parse(input);
	return inTransaction(async (tx) => {
		const stored = await findPersonForUpdate(tx, actor, id);
		if (!stored) throw new NotFoundError();
		const { identityHash, person: before } = stored;
		const version = new Date(updatedAt);
		if (before.updatedAt.getTime() !== version.getTime()) throw new ConflictError();
		const changes = editIdentity(fields, { identityHash, identityType: before.identityType });
		const diff = diffChanges({ ...before, identityHash }, changes);
		if (!Object.keys(diff).length) return before;
		for (const field of ['email', 'birthDate'] as const)
			if (diff[field]) await assertMayChangeLogin(actor, id, field, tx);
		await assertCitiesExist(tx, [fields]);
		const person = await updatePersonFields(tx, actor, id, version, changes);
		if (!person) throw new ConflictError();
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'person.updated',
			entityType: 'person',
			entityId: id,
			branchId: person.homeBranchId,
			diff
		});
		if (diff.email) await ensureAccount(tx, actor.personId, person);
		return { ...person, branchName: before.branchName };
	});
}

type EmailTarget = { id: string; homeBranchId: string; email?: string | null };

export async function givePersonEmail(
	tx: Tx,
	actorPersonId: string,
	person: EmailTarget,
	email: string
) {
	await setEmail(tx, person.id, email);
	await recordAudit(tx, {
		actorPersonId,
		action: 'person.updated',
		entityType: 'person',
		entityId: person.id,
		branchId: person.homeBranchId,
		diff: { email: { before: person.email ?? null, after: email } }
	});
}
