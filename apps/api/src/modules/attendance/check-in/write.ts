import type { Tx } from '../../../db/client';
import { NotFoundError } from '../../../errors';
import { createdDiff, diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import type { AttendanceService } from '../service-repository';
import { insertAttendances, removeAttendance } from './repository';

export async function recordCheckIns(
	tx: Tx,
	actor: Actor,
	service: AttendanceService,
	personIds: string[],
	method: Parameters<typeof insertAttendances>[4]
) {
	const rows = await insertAttendances(tx, service.id, personIds, actor.personId, method);
	if (rows.length)
		await recordAudit(
			tx,
			rows.map(({ id, personId }) => ({
				action: 'attendance.created',
				entityType: 'attendance',
				entityId: id,
				actorPersonId: actor.personId,
				branchId: service.branchId,
				diff: createdDiff({
					personId,
					serviceId: service.id,
					method,
					checkedInByPersonId: actor.personId
				})
			}))
		);
	const created = new Set(rows.map(({ personId }) => personId));
	return {
		checkedIn: personIds.filter((id) => created.has(id)),
		alreadyCheckedIn: personIds.filter((id) => !created.has(id))
	};
}

export async function removeCheckIn(
	tx: Tx,
	actor: Actor,
	service: AttendanceService,
	personId: string
) {
	const deletedAt = new Date();
	const row = await removeAttendance(tx, service.id, personId, deletedAt);
	if (!row) throw new NotFoundError();
	await recordAudit(tx, {
		actorPersonId: actor.personId,
		branchId: service.branchId,
		action: 'attendance.removed',
		entityType: 'attendance',
		entityId: row.id,
		diff: diffChanges({ deletedAt: null }, { deletedAt })
	});
	return { ok: true };
}
