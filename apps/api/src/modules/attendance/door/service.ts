import {
	attendancePeopleInput,
	branchParams,
	doorFamilyInput,
	doorSearchQuery,
	undoCheckInInput,
	walkInInput
} from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { ForbiddenError, NotFoundError } from '../../../errors';
import { diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { assertCheckInBranch, getCheckInBranchIds } from '../../scope/scope';
import { recordCheckIns, removeCheckIn } from '../check-in/write';
import { findService, openingCandidates } from '../service-repository';
import { assertOpen, latestOpeningCandidate, openWithWindows } from '../window';
import {
	addWalkIns,
	countCheckIns,
	familyPeople,
	lastWeekCheckIns,
	registerPeople
} from './repository';
import { doorPeoplePage } from './search';

async function openDoorService(actor: Actor, id: string, now?: Date, tx?: Tx, update = false) {
	const scope = getCheckInBranchIds(actor);
	const service = await findService(id, {
		scope,
		tx,
		lock: tx ? (update ? 'update' : 'share') : undefined
	});
	if (!service) throw new NotFoundError();
	assertCheckInBranch(actor, [
		service.branchId,
		...(service.participantId ? [service.participantId] : [])
	]);
	await assertOpen(service, now);
	return service;
}

export async function doorServices(actor: Actor) {
	const scope = getCheckInBranchIds(actor);
	if (!scope.length) throw new ForbiddenError();
	const now = new Date();
	const candidates = await openingCandidates(scope, now, latestOpeningCandidate(now));
	return (await openWithWindows(candidates, now)).map(({ service, window }) => ({
		id: service.id,
		name: service.name,
		branchName: service.branchName,
		startsAt: service.startsAt.toISOString(),
		endsAt: service.endsAt.toISOString(),
		opensAt: window.opensAt.toISOString(),
		closesAt: window.closesAt.toISOString(),
		walkIns: service.walkInCount
	}));
}

export async function searchCheckInPeople(actor: Actor, input: unknown, now = new Date()) {
	const { serviceId, q, cursor } = doorSearchQuery.parse(input);
	const service = await openDoorService(actor, serviceId, now);
	return doorPeoplePage(service, q, cursor, now);
}

export async function doorCheckIn(actor: Actor, input: unknown, now?: Date) {
	const { serviceId, personIds } = attendancePeopleInput.parse(input);
	const ids = [...new Set(personIds)];
	return inTransaction(async (tx) => {
		const service = await openDoorService(actor, serviceId, now, tx);
		if ((await registerPeople(tx, ids)).length !== ids.length) throw new NotFoundError();
		return recordCheckIns(tx, actor, service, ids, 'door');
	});
}

export async function doorFamilyCheckIn(actor: Actor, input: unknown, now?: Date) {
	const { serviceId, householdId } = doorFamilyInput.parse(input);
	return inTransaction(async (tx) => {
		const service = await openDoorService(actor, serviceId, now, tx);
		const ids = await familyPeople(tx, householdId);
		if (!ids.length) throw new NotFoundError();
		return recordCheckIns(tx, actor, service, ids, 'door');
	});
}

export function undoCheckIn(actor: Actor, input: unknown, now?: Date) {
	const { serviceId, personId } = undoCheckInInput.parse(input);
	return inTransaction(async (tx) =>
		removeCheckIn(tx, actor, await openDoorService(actor, serviceId, now, tx), personId)
	);
}

export async function changeWalkIns(actor: Actor, input: unknown, now?: Date) {
	const { serviceId, delta } = walkInInput
		.extend({ serviceId: branchParams.shape.id })
		.parse(input);
	return inTransaction(async (tx) => {
		const service = await openDoorService(actor, serviceId, now, tx, true);
		const row = await addWalkIns(tx, service.id, delta);
		if (!row) return { walkIns: service.walkInCount };
		const diff = diffChanges({ walkInCount: service.walkInCount }, { walkInCount: row.walkIns });
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			branchId: service.branchId,
			entityType: 'service',
			entityId: service.id,
			action: 'service.walk_ins_changed',
			diff
		});
		return row;
	});
}

export async function doorCounts(actor: Actor, id: string, now = new Date()) {
	branchParams.parse({ id });
	const service = await openDoorService(actor, id, now);
	const [current, lastWeek] = await Promise.all([
		countCheckIns(id),
		lastWeekCheckIns(service, now)
	]);
	return { now: current, lastWeek };
}
