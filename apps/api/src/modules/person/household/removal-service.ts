import { personParams } from '@grii/shared';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import { suspendAccounts } from '../../account/service';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { isBranchAdminOrSuper } from '../../scope/scope';
import {
	hasLiveRole,
	hasOtherMember,
	lockHousehold,
	markHouseholdRemoved,
	markPeopleRemoved,
	removalTargets
} from './household-repository';
import { inTransaction } from '../repository';

async function remove(actor: Actor, id: string, entityType: 'person' | 'household') {
	if (!isBranchAdminOrSuper(actor)) {
		if (actor.roles.some(({ role }) => role === 'pastor')) throw new NotFoundError();
		throw new ForbiddenError();
	}
	personParams.parse({ id });
	const personId = entityType === 'person' ? id : undefined;
	return inTransaction(async (tx) => {
		const household = await lockHousehold(tx, actor, personId ? { personId } : { householdId: id });
		if (!household) throw new NotFoundError();
		const members = await removalTargets(tx, actor, household.id, personId);
		if (!members.length) throw new NotFoundError();
		const ids = members.map((member) => member.id);
		if (await hasLiveRole(tx, actor, ids))
			throw new ValidationError({ person: 'error_remove_staff_first' });

		const deletedAt = new Date();
		const common = {
			actorPersonId: actor.personId,
			branchId: household.branchId,
			diff: diffChanges({ deletedAt: null }, { deletedAt })
		};
		const entries = ids.map((entityId) => ({
			...common,
			action: 'person.removed',
			entityType: 'person',
			entityId
		}));
		if (!personId || !(await hasOtherMember(tx, actor, household.id, personId))) {
			await markHouseholdRemoved(tx, actor, household.id, deletedAt);
			entries.push({
				...common,
				action: 'household.removed',
				entityType: 'household',
				entityId: household.id
			});
		}
		await markPeopleRemoved(tx, actor, ids, deletedAt);
		await recordAudit(tx, entries);
		await suspendAccounts(tx, actor.personId, household.branchId, ids);
		return {};
	});
}

export function removePerson(actor: Actor, id: string) {
	return remove(actor, id, 'person');
}

export function removeHousehold(actor: Actor, id: string) {
	return remove(actor, id, 'household');
}
