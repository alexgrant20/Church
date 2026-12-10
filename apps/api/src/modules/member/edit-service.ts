import { memberUpdateInput, personParams } from '@grii/shared';
import { inTransaction } from '../../db/client';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../errors';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { assertCitiesExist } from '../location/service';
import { sealIdentity } from '../person/identity';
import { hitIpLimit } from '../registration/code/service';
import type { Actor } from '../scope/actor';
import { loadMyHousehold } from './household-service';
import { updateMemberFields } from './repository';

export async function updateMyPerson(actor: Actor, id: string, input: unknown, ip: string) {
	try {
		return await saveMyPerson(actor, id, input);
	} catch (error) {
		// A taken number spends from the per-IP allowance, so the register cannot be probed for IDs.
		if (error instanceof ValidationError && error.fields.identityNumber)
			await inTransaction((tx) => hitIpLimit(tx, ip, 'submit'));
		throw error;
	}
}

function saveMyPerson(actor: Actor, id: string, input: unknown) {
	personParams.parse({ id });
	const { updatedAt, identityType, identityNumber, ...fields } = memberUpdateInput.parse(input);
	return inTransaction(async (tx) => {
		const household = await loadMyHousehold(actor, tx);
		const target = household.people.find((p) => p.id === id);
		const before = household.stored.find((p) => p.id === id);
		if (!target || !before) throw new NotFoundError();
		if (!target.canEdit) throw new ForbiddenError();
		const touchesIdentity = identityNumber !== undefined || identityType !== undefined;
		if (before.identityType && touchesIdentity)
			throw new ForbiddenError({ identityNumber: 'error_locked' });
		const version = new Date(updatedAt);
		if (before.updatedAt.getTime() !== version.getTime()) throw new ConflictError();
		const changes =
			identityType && identityNumber
				? { ...fields, identityType, ...sealIdentity(identityType, identityNumber) }
				: fields;
		const diff = diffChanges(before, changes);
		if (!Object.keys(diff).length) return target;
		await assertCitiesExist(tx, [fields]);
		if (!(await updateMemberFields(tx, before, version, changes))) throw new ConflictError();
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'person.updated',
			entityType: 'person',
			entityId: id,
			branchId: before.homeBranchId,
			diff
		});
		const after = await loadMyHousehold(actor, tx);
		return after.people.find((p) => p.id === id)!;
	});
}
