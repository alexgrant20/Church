import { branchParams, preCheckInInput, type MemberServiceCheckIn } from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { ConflictError, NotFoundError } from '../../../errors';
import { createdDiff, diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { verifyHousehold } from '../check-in/household';
import { findService, type AttendanceService } from '../service-repository';
import { insertPicks, lockMemberHousehold, picksForService, removePicks } from './repository';

function closesAt(service: AttendanceService) {
	return service.preCheckInClosesAt ?? service.startsAt;
}

export async function preCheckInView(
	service: AttendanceService,
	householdIds: string[],
	now: Date
): Promise<MemberServiceCheckIn['preCheckIn']> {
	if (!service.preCheckIn) return { on: false, open: false, closesAt: null, picked: [] };
	const picks = await picksForService(service.id, householdIds);
	const closes = closesAt(service);
	return {
		on: true,
		open: now < closes,
		closesAt: closes.toISOString(),
		picked: picks.map(({ personId }) => personId)
	};
}

async function auditPickChanges(
	tx: Tx,
	actor: Actor,
	service: AttendanceService,
	before: string[],
	after: string[]
) {
	const added = after.filter((personId) => !before.includes(personId));
	const removed = before.filter((personId) => !after.includes(personId));
	const shared = {
		actorPersonId: actor.personId,
		branchId: service.branchId,
		entityType: 'pre_check_in'
	};
	if (removed.length) {
		const deletedAt = new Date();
		const rows = await removePicks(tx, service.id, removed, deletedAt);
		await recordAudit(
			tx,
			rows.map(({ id }) => ({
				...shared,
				action: 'pre_check_in.removed',
				entityId: id,
				diff: diffChanges({ deletedAt: null }, { deletedAt })
			}))
		);
	}
	if (added.length) {
		const rows = await insertPicks(tx, service.id, added, actor.personId);
		await recordAudit(
			tx,
			rows.map(({ id, personId }) => ({
				...shared,
				action: 'pre_check_in.created',
				entityId: id,
				diff: createdDiff({ personId, serviceId: service.id, byPersonId: actor.personId })
			}))
		);
	}
}

export async function setPreCheckIn(actor: Actor, serviceId: string, ids: unknown, now?: Date) {
	branchParams.parse({ id: serviceId });
	const { personIds } = preCheckInInput.parse({ personIds: ids });
	const picked = [...new Set(personIds)].sort();
	return inTransaction(async (tx) => {
		const service = await findService(serviceId, { tx, lock: 'share' });
		if (!service) throw new NotFoundError();
		if (!service.preCheckIn) throw new ConflictError('error_pre_check_in_off');
		if (!(await lockMemberHousehold(tx, actor.personId))) throw new NotFoundError();
		if ((now ?? new Date()) >= closesAt(service))
			throw new ConflictError('error_pre_check_in_closed');
		const household = await verifyHousehold(tx, actor, serviceId, picked);
		const existing = await picksForService(serviceId, household, tx);
		await auditPickChanges(
			tx,
			actor,
			service,
			existing.map(({ personId }) => personId),
			picked
		);
		return { picked };
	});
}
