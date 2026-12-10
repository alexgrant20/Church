import {
	attendancePeopleInput,
	branchParams,
	doorSearchQuery,
	expectedWalkInsInput,
	undoCheckInInput
} from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { getAccessibleBranchIds } from '../../scope/scope';
import { recordCheckIns, removeCheckIn } from '../check-in/write';
import { registerPeople } from '../door/repository';
import { doorPeoplePage } from '../door/search';
import { findService } from '../service-repository';
import { writeExpectedWalkIns } from './repository';

async function writableService(
	tx: Tx,
	actor: Actor,
	id: string,
	lock: 'share' | 'update' = 'share'
) {
	const service = await findService(id, {
		scope: getAccessibleBranchIds(actor),
		published: false,
		hostOnly: true,
		tx,
		lock
	});
	if (!service) throw new NotFoundError();
	return service;
}

// Same church-wide search as the door, but for any service the admin can correct, open or not.
export async function attendanceSearch(actor: Actor, id: string, input: unknown, now = new Date()) {
	const { q, cursor } = doorSearchQuery.omit({ serviceId: true }).parse(input);
	const service = await findService(id, {
		scope: getAccessibleBranchIds(actor),
		published: false,
		hostOnly: true
	});
	if (!service) throw new NotFoundError();
	return doorPeoplePage(service, q, cursor, now);
}

export async function staffCheckIn(actor: Actor, input: unknown) {
	const { serviceId, personIds } = attendancePeopleInput.parse(input);
	const ids = [...new Set(personIds)];
	return inTransaction(async (tx) => {
		const service = await writableService(tx, actor, serviceId);
		if ((await registerPeople(tx, ids)).length !== ids.length) throw new NotFoundError();
		return recordCheckIns(tx, actor, service, ids, 'staff');
	});
}

export function staffUndo(actor: Actor, input: unknown) {
	const { serviceId, personId } = undoCheckInInput.parse(input);
	return inTransaction(async (tx) =>
		removeCheckIn(tx, actor, await writableService(tx, actor, serviceId), personId)
	);
}

export async function setExpectedWalkIns(actor: Actor, serviceId: string, value: unknown) {
	branchParams.parse({ id: serviceId });
	const { count } = expectedWalkInsInput.parse({ count: value });
	return inTransaction(async (tx) => {
		const service = await writableService(tx, actor, serviceId, 'update');
		const diff = diffChanges(service, { expectedWalkInCount: count });
		if (Object.keys(diff).length) {
			await writeExpectedWalkIns(tx, serviceId, service.branchId, count);
			await recordAudit(tx, {
				actorPersonId: actor.personId,
				branchId: service.branchId,
				entityType: 'service',
				entityId: serviceId,
				action: 'service.expected_walk_ins_changed',
				diff
			});
		}
		return { expectedWalkIns: count };
	});
}
