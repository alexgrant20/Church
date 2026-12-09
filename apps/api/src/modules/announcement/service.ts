import { announcementInput, announcementPatch, announcementQuery } from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import type { Actor } from '../scope/actor';
import {
	insertAnnouncement,
	listRows,
	liveBranches,
	lockAnnouncement,
	ownedBranch,
	replaceShares,
	saveAnnouncement,
	shares,
	type Announcement
} from './repository';

export async function listAnnouncements(actor: Actor, branchId: string, query: unknown) {
	const { limit, cursor } = announcementQuery.parse(query);
	if (!(await ownedBranch(actor, branchId))) throw new NotFoundError();
	const rows = await listRows(actor, branchId, limit, cursor);
	const page = rows.slice(0, limit);
	const byAnnouncement = new Map<string, { id: string; name: string }[]>();
	for (const { announcementId, ...branch } of await shares(page.map(({ id }) => id))) {
		const group = byAnnouncement.get(announcementId) ?? [];
		group.push(branch);
		byAnnouncement.set(announcementId, group);
	}
	const last = page.at(-1);
	return {
		items: page.map((row) => ({ ...row, alsoBranches: byAnnouncement.get(row.id) ?? [] })),
		nextCursor: last && rows.length > limit ? last.showUntil + '/' + last.id : null
	};
}

export function createAnnouncement(actor: Actor, branchId: string, input: unknown) {
	const { alsoBranchIds = [], ...fields } = announcementInput.parse(input);
	return inTransaction(async (tx) => {
		if (!(await ownedBranch(actor, branchId, tx))) throw new NotFoundError();
		const ids = await validateShares(tx, branchId, alsoBranchIds);
		const row = await insertAnnouncement(tx, { branchId, ...fields });
		await replaceShares(tx, row.id, [], ids);
		await audit(
			tx,
			actor,
			row,
			'created',
			createdDiff({ branchId, ...fields, alsoBranchIds: ids })
		);
		return row;
	});
}

export function editAnnouncement(actor: Actor, id: string, input: unknown) {
	const { updatedAt, alsoBranchIds, ...fields } = announcementPatch.parse(input);
	return inTransaction(async (tx) => {
		const before = await lockAnnouncement(tx, actor, id);
		if (!before) throw new NotFoundError();
		if (before.updatedAt.getTime() !== Date.parse(updatedAt)) throw new ConflictError();
		announcementInput.parse({ ...before, ...fields });
		const shareDiff = alsoBranchIds ? await editShares(tx, before, alsoBranchIds) : {};
		const diff = { ...diffChanges(before, fields), ...shareDiff };
		if (!Object.keys(diff).length) return before;
		const row = await saveAnnouncement(tx, before, fields);
		await audit(tx, actor, row, 'updated', diff);
		return row;
	});
}

export function removeAnnouncement(actor: Actor, id: string) {
	return inTransaction(async (tx) => {
		const before = await lockAnnouncement(tx, actor, id);
		if (!before) throw new NotFoundError();
		const deletedAt = new Date();
		const row = await saveAnnouncement(tx, before, { deletedAt });
		await audit(tx, actor, row, 'removed', diffChanges(before, { deletedAt }));
		return { ok: true };
	});
}

async function editShares(tx: Tx, before: Announcement, ids: string[]) {
	const previous = (await shares([before.id], tx)).map(({ id }) => id).sort();
	const next = await validateShares(tx, before.branchId, ids);
	await replaceShares(tx, before.id, previous, next);
	return diffChanges({ alsoBranchIds: previous }, { alsoBranchIds: next });
}

async function validateShares(tx: Tx, owner: string, input: string[]) {
	const ids = [...new Set(input)].sort();
	if (ids.includes(owner) || (ids.length && (await liveBranches(tx, ids)).length !== ids.length)) {
		throw new ValidationError({ alsoBranchIds: 'error_invalid' });
	}
	return ids;
}

function audit(tx: Tx, actor: Actor, row: Announcement, action: string, diff: object) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		action: 'announcement.' + action,
		entityType: 'announcement',
		entityId: row.id,
		branchId: row.branchId,
		diff
	});
}
