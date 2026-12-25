import {
	addMonths,
	financeEntryInput,
	financeEntryQuery,
	financeEntryVersion,
	type FinanceEntryInput
} from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import type { Actor } from '../scope/actor';
import { assertFinanceBranch, requireFinance } from './access';
import { auditFinance } from './audit';
import { assertOpenDate, lockFinanceBook } from './book-service';
import { lockCategory } from './category-repository';
import {
	entryRows,
	findEntry,
	insertEntry,
	removeEntries,
	saveEntry,
	type FinanceEntry
} from './entry-repository';

export const monthRange = (month: string): [string, string] => [
	month + '-01',
	addMonths(month, 1) + '-01'
];

export async function listEntries(actor: Actor, branchId: string, query: unknown) {
	const { month, kind, cursor, limit } = financeEntryQuery.parse(query);
	assertFinanceBranch(actor, branchId);
	const rows = await entryRows(branchId, monthRange(month), limit, kind, cursor);
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	return {
		items: page,
		nextCursor: last && rows.length > limit ? last.date + '/' + last.id : null
	};
}

export function createEntry(actor: Actor, branchId: string, input: unknown) {
	const fields = entryFields(financeEntryInput.parse(input));
	return inTransaction(async (tx) => {
		assertOpenDate(await lockFinanceBook(tx, actor, branchId), fields.date);
		await assertCategory(tx, fields);
		const row = await insertEntry(tx, {
			...fields,
			branchId,
			recordedByPersonId: actor.personId
		});
		await auditEntry(tx, actor, row, 'created', createdDiff(fields));
		return { id: row.id };
	});
}

export function editEntry(actor: Actor, id: string, input: unknown) {
	const fields = entryFields(financeEntryInput.parse(input));
	const { updatedAt } = financeEntryVersion.parse(input);
	return inTransaction(async (tx) => {
		const { book, entry } = await lockOpenEntry(tx, actor, id);
		// An offering changes only through its day, which keeps one amount per category and place.
		if (entry.kind !== fields.kind) throw new ValidationError({ kind: 'error_invalid' });
		if (entry.updatedAt.getTime() !== Date.parse(updatedAt)) throw new ConflictError();
		assertOpenDate(book, fields.date);
		await assertCategory(tx, fields, entry.categoryId);
		const diff = diffChanges(entry, fields);
		if (Object.keys(diff).length) {
			await saveEntry(tx, id, fields);
			await auditEntry(tx, actor, entry, 'updated', diff);
		}
		return { id };
	});
}

export function removeEntry(actor: Actor, id: string) {
	return inTransaction(async (tx) => {
		const { entry } = await lockOpenEntry(tx, actor, id);
		await removeEntries(tx, [id]);
		await auditEntry(
			tx,
			actor,
			entry,
			'removed',
			diffChanges({ removed: false }, { removed: true })
		);
		return { ok: true };
	});
}

export async function readableEntry(actor: Actor, id: string, conn?: Tx) {
	requireFinance(actor);
	const entry = await findEntry(id, conn);
	if (!entry) throw new NotFoundError();
	assertFinanceBranch(actor, entry.branchId);
	return entry;
}

// Read again after the lock: another write may have changed the entry while this one waited.
export async function lockOpenEntry(tx: Tx, actor: Actor, id: string) {
	const { branchId } = await readableEntry(actor, id, tx);
	const book = await lockFinanceBook(tx, actor, branchId);
	const entry = await readableEntry(actor, id, tx);
	assertOpenDate(book, entry.date);
	return { book, entry };
}

function entryFields(input: FinanceEntryInput) {
	return {
		kind: input.kind,
		date: input.date,
		amount: input.amount,
		place: input.place,
		toPlace: input.kind === 'transfer' ? input.toPlace : null,
		categoryId: input.kind === 'transfer' ? null : input.categoryId,
		note: input.note ?? null
	};
}

async function assertCategory(
	tx: Tx,
	{ kind, categoryId }: ReturnType<typeof entryFields>,
	current?: string | null
) {
	if (!categoryId) return;
	const category = await lockCategory(tx, categoryId, 'share');
	if (category?.kind !== kind || (category.archivedAt && categoryId !== current))
		throw new ValidationError({ categoryId: 'error_invalid' });
}

export function auditEntry(
	tx: Tx,
	actor: Actor,
	{ id, branchId }: Pick<FinanceEntry, 'id' | 'branchId'>,
	action: string,
	diff: object
) {
	return auditFinance(tx, actor, [{ entity: 'finance_entry', id, branchId, action, diff }]);
}
