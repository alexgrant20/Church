import { branchParams, rangeQuery, serviceInput, servicePatch } from '@grii/shared';
import { inTransaction, type Tx } from '../../../db/client';
import { NotFoundError, ValidationError } from '../../../errors';
import { peopleWithReadablePhotos, personPhotoUrl } from '../../attachment/service';
import { gridHeadCounts } from '../../attendance/report/service';
import { createdDiff, diffChanges } from '../../audit/diff';
import { recordAudit } from '../../audit/record';
import type { Actor } from '../../scope/actor';
import { assertBranchInScope } from '../../scope/scope';
import { activeBranch } from '../branch-repository';
import { notifyServiceChange } from '../speaker/mail';
import { inBookingTransaction, writeBooking } from '../speaker/service';
import {
	checkVersion,
	editableFields,
	resolvePatch,
	serviceTimes,
	speakerFields,
	type PatchInput
} from './fields';
import {
	gridRows,
	insertService,
	jointBranchIds,
	liveBranchIds,
	lockService,
	replaceJointBranches,
	saveService,
	type ServiceRow
} from './repository';

export async function gridServices(actor: Actor, branchId: string, query: unknown) {
	branchParams.parse({ id: branchId });
	assertBranchInScope(actor, branchId);
	const { from, to } = rangeQuery.parse(query);
	const branch = await activeBranch(actor, branchId);
	if (!branch) throw new NotFoundError();
	const rows = await gridRows(actor, branchId, branch.timezone, from, to);
	const [photos, counts] = await Promise.all([
		peopleWithReadablePhotos(
			actor,
			rows.flatMap(({ personId }) => (personId ? [personId] : []))
		),
		gridHeadCounts(
			actor,
			branchId,
			rows.map(({ id }) => id)
		)
	]);
	const items = rows.map(({ personId, fullName, visitingName, church, ...row }) => ({
		...row,
		headCount: counts.get(row.id) ?? 0,
		editable: row.hostBranchId === branchId,
		speaker:
			personId && fullName
				? { personId, fullName, photoUrl: photos.has(personId) ? personPhotoUrl(personId) : null }
				: visitingName
					? { visitingName, church }
					: null
	}));
	return { items };
}

export async function createService(actor: Actor, branchId: string, input: unknown) {
	branchParams.parse({ id: branchId });
	assertBranchInScope(actor, branchId);
	const fields = serviceInput.parse(input);
	return inBookingTransaction(async (tx) => {
		const branch = await activeBranch(actor, branchId, tx);
		if (!branch) throw new NotFoundError();
		const times = await serviceTimes(
			tx,
			branch.timezone,
			fields.date,
			fields.startTime,
			fields.endTime
		);
		const joints = await validateJoints(tx, branchId, fields.jointBranchIds ?? []);
		const values = {
			...editableFields(fields),
			name: fields.name,
			language: fields.language,
			...times,
			...speakerFields(fields)
		};
		const booking = values.speakerPersonId
			? { personId: values.speakerPersonId, ...times }
			: undefined;
		const service = await writeBooking(tx, booking, true, () =>
			insertService(tx, { branchId, ...values })
		);
		await replaceJointBranches(tx, service.id, [], joints);
		await auditService(
			tx,
			actor,
			service,
			'created',
			createdDiff({ ...values, status: service.status, jointBranchIds: joints })
		);
		return service;
	});
}

export async function applyServicePatch(tx: Tx, actor: Actor, id: string, patch: PatchInput) {
	const row = await lockService(tx, actor, id);
	if (!row) throw new NotFoundError();
	const before = row.service;
	assertBranchInScope(actor, before.branchId);
	checkVersion(before, patch.updatedAt);
	const changes = await resolvePatch(tx, row, patch);
	const diff = diffChanges(before, changes);
	const jointDiff = patch.jointBranchIds ? await editJoints(tx, before, patch.jointBranchIds) : {};
	const { speakerPersonId: personId } = changes;
	const checkRole = personId !== before.speakerPersonId;
	const booking =
		personId && (checkRole || diff.startsAt || diff.endsAt)
			? {
					personId,
					startsAt: changes.startsAt ?? before.startsAt,
					endsAt: changes.endsAt ?? before.endsAt,
					exceptServiceId: id
				}
			: undefined;
	const auditDiff = { ...diff, ...jointDiff };
	if (!booking && !Object.keys(auditDiff).length) return { before, after: before };
	const after = await writeBooking(tx, booking, checkRole, () =>
		// Pre-check-in is planning, not an edit; it keeps the service tied to its template.
		saveService(tx, before, {
			...changes,
			edited: onlyPreCheckIn(auditDiff) ? before.edited : true
		})
	);
	await auditService(tx, actor, after, 'updated', auditDiff);
	await notifyServiceChange(tx, before, after, row);
	return { before, after };
}

function onlyPreCheckIn(diff: object) {
	return Object.keys(diff).every((key) => key === 'preCheckIn' || key === 'preCheckInClosesAt');
}

export async function editService(actor: Actor, id: string, input: unknown) {
	branchParams.parse({ id });
	const patch = servicePatch.parse(input);
	return inBookingTransaction(async (tx) => (await applyServicePatch(tx, actor, id, patch)).after);
}

export async function deleteService(actor: Actor, id: string) {
	branchParams.parse({ id });
	return inTransaction(async (tx) => {
		const row = await lockService(tx, actor, id);
		if (!row) throw new NotFoundError();
		assertBranchInScope(actor, row.service.branchId);
		const deletedAt = new Date();
		const after = await saveService(tx, row.service, { deletedAt });
		await notifyServiceChange(tx, row.service, after, row);
		await auditService(tx, actor, row.service, 'removed', diffChanges(row.service, { deletedAt }));
		return { ok: true };
	});
}

async function editJoints(tx: Tx, before: ServiceRow, ids: string[]) {
	const previous = await jointBranchIds(tx, before.id);
	const next = await validateJoints(tx, before.branchId, ids);
	await replaceJointBranches(tx, before.id, previous, next);
	return diffChanges({ jointBranchIds: previous }, { jointBranchIds: next });
}

async function validateJoints(tx: Tx, hostId: string, ids: string[]) {
	const unique = [...new Set(ids)].sort();
	if (
		unique.includes(hostId) ||
		(unique.length && (await liveBranchIds(tx, unique)).length !== unique.length)
	) {
		throw new ValidationError({ jointBranchIds: 'error_invalid' });
	}
	return unique;
}

export function auditService(
	tx: Tx,
	actor: Actor,
	service: ServiceRow,
	action: string,
	diff: object
) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		action: 'service.' + action,
		entityType: 'service',
		entityId: service.id,
		branchId: service.branchId,
		diff
	});
}
