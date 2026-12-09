import { branchInput, branchListQuery, branchParams, branchUpdateInput } from '@grii/shared';
import { isBranchAdminOrSuper } from '../scope/scope';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import type { Actor } from '../scope/actor';
import { requireSuperadmin } from '../scope/scope';
import {
	branchPage,
	branchOptionPage,
	findBranchFields,
	inTransaction,
	insertBranch,
	readBranch,
	updateBranchFields
} from './repository';

export async function listBranches(actor: Actor, query: unknown = {}) {
	const { cursor, limit } = branchListQuery.parse(query);
	return branchPage(actor, cursor, Math.min(limit, 100));
}

export function listBranchOptions(actor: Actor, query: unknown) {
	if (!isBranchAdminOrSuper(actor)) throw new NotFoundError();
	const { cursor, limit } = branchListQuery.parse(query);
	return branchOptionPage(cursor, limit);
}

export async function getBranch(actor: Actor, id: string) {
	branchParams.parse({ id });
	const branch = await readBranch(actor, id);
	if (!branch) throw new NotFoundError();
	return branch;
}

export async function createBranch(actor: Actor, input: unknown) {
	requireSuperadmin(actor);
	const fields = branchInput.parse(input);
	return inTransaction(async (tx) => {
		const branch = await insertBranch(tx, fields);
		if (!branch) throw new ValidationError({ code: 'error_branch_code_taken' });
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'branch.created',
			entityType: 'branch',
			entityId: branch.id,
			branchId: branch.id,
			diff: createdDiff(fields)
		});
		return branch;
	});
}

export async function updateBranch(actor: Actor, id: string, input: unknown) {
	requireSuperadmin(actor);
	branchParams.parse({ id });
	const { updatedAt, ...fields } = branchUpdateInput.parse(input);
	return inTransaction(async (tx) => {
		const before = await findBranchFields(tx, actor, id);
		if (!before) throw new NotFoundError();
		const version = new Date(updatedAt);
		if (before.updatedAt.getTime() !== version.getTime()) throw new ConflictError();
		const diff = diffChanges(before, fields);
		if (Object.keys(diff).length === 0) return before;
		const branch = await updateBranchFields(tx, actor, id, version, fields);
		if (!branch) throw new ConflictError();
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'branch.updated',
			entityType: 'branch',
			entityId: id,
			branchId: id,
			diff
		});
		return branch;
	});
}
