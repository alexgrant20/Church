import { financeCategoryInput, financeCategoryPatch } from '@grii/shared';
import { inTransaction } from '../../db/client';
import { ForbiddenError, NotFoundError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import type { Actor } from '../scope/actor';
import { requireFinance } from './access';
import { auditFinance } from './audit';
import { insertCategory, listCategories, lockCategory, saveCategory } from './category-repository';

const view = ({
	id,
	kind,
	name,
	archivedAt
}: Awaited<ReturnType<typeof listCategories>>[number]) => ({
	id,
	kind,
	name,
	archived: archivedAt !== null
});

export async function getCategories(actor: Actor) {
	requireFinance(actor);
	return { items: (await listCategories()).map(view) };
}

// One list serves every branch, so changing it takes access to all of them.
function requireAllBranches(actor: Actor) {
	if (requireFinance(actor) !== 'all') throw new ForbiddenError();
}

export function createCategory(actor: Actor, input: unknown) {
	requireAllBranches(actor);
	const fields = financeCategoryInput.parse(input);
	return inTransaction(async (tx) => {
		const row = await insertCategory(tx, fields);
		await auditFinance(tx, actor, [
			{
				entity: 'finance_category',
				id: row.id,
				branchId: null,
				action: 'created',
				diff: createdDiff(fields)
			}
		]);
		return view(row);
	});
}

export function editCategory(actor: Actor, id: string, input: unknown) {
	requireAllBranches(actor);
	const { name, archived } = financeCategoryPatch.parse(input);
	return inTransaction(async (tx) => {
		const before = await lockCategory(tx, id, 'update');
		if (!before) throw new NotFoundError();
		const fields = {
			name: name ?? before.name,
			archivedAt:
				archived === undefined || archived === (before.archivedAt !== null)
					? before.archivedAt
					: archived
						? new Date()
						: null
		};
		const diff = diffChanges(before, fields);
		if (!Object.keys(diff).length) return view(before);
		const row = await saveCategory(tx, id, fields);
		await auditFinance(tx, actor, [
			{ entity: 'finance_category', id, branchId: null, action: 'updated', diff }
		]);
		return view(row);
	});
}
