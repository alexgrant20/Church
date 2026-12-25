import { offeringsInput } from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import type { Actor } from '../scope/actor';
import { auditFinance } from './audit';
import { assertOpenDate, branchBook, lockFinanceBook } from './book-service';
import { listCategories } from './category-repository';
import {
	offeringRows,
	offeringVersion,
	removeEntries,
	saveOfferings,
	type FinanceEntry
} from './entry-repository';

const places = ['cash', 'bank'] as const;

export async function getOfferings(actor: Actor, branchId: string, date: string) {
	if (!(await branchBook(actor, branchId)).book) throw new NotFoundError();
	const [version, rows, categories] = await Promise.all([
		offeringVersion(branchId, date),
		offeringRows(branchId, date),
		listCategories()
	]);
	const items = categories
		.filter(({ kind }) => kind === 'offering')
		.map(({ id, name, archivedAt }) => ({
			categoryId: id,
			name,
			archived: archivedAt !== null,
			cash: amountOf(rows, id, 'cash'),
			bank: amountOf(rows, id, 'bank')
		}))
		.filter(({ archived, cash, bank }) => !archived || cash !== null || bank !== null);
	return { version, items };
}

const amountOf = (rows: FinanceEntry[], categoryId: string, place: (typeof places)[number]) =>
	rows.find((row) => row.categoryId === categoryId && row.place === place)?.amount ?? null;

export async function setOfferings(actor: Actor, branchId: string, date: string, input: unknown) {
	const { version, amounts } = offeringsInput.parse(input);
	const categories = await listCategories();
	await inTransaction(async (tx) => {
		assertOpenDate(await lockFinanceBook(tx, actor, branchId), date);
		if ((await offeringVersion(branchId, date, tx)) !== version) throw new ConflictError();
		const before = await offeringRows(branchId, date, tx);
		const wanted = amounts.flatMap(({ categoryId, ...amount }) =>
			places.map((place) => ({
				categoryId,
				place,
				amount: amount[place],
				old: before.find((row) => row.categoryId === categoryId && row.place === place)
			}))
		);
		const usable = new Set([
			...categories
				.filter(({ kind, archivedAt }) => kind === 'offering' && !archivedAt)
				.map(({ id }) => id),
			...before.map(({ categoryId }) => categoryId)
		]);
		if (wanted.some(({ categoryId }) => !usable.has(categoryId)))
			throw new ValidationError({ amounts: 'error_invalid' });
		await saveChanges(tx, actor, branchId, date, wanted);
	});
	return getOfferings(actor, branchId, date);
}

type Wanted = {
	categoryId: string;
	place: (typeof places)[number];
	amount: number | null;
	old?: FinanceEntry;
};

async function saveChanges(tx: Tx, actor: Actor, branchId: string, date: string, wanted: Wanted[]) {
	const removed = wanted.flatMap(({ amount, old }) => (amount === null && old ? [old] : []));
	const changed = wanted.flatMap(({ amount, old, ...row }) =>
		amount !== null && amount !== old?.amount ? [{ ...row, amount }] : []
	);
	if (removed.length)
		await removeEntries(
			tx,
			removed.map(({ id }) => id)
		);
	const saved = changed.length
		? await saveOfferings(
				tx,
				changed.map((row) => ({
					...row,
					kind: 'offering' as const,
					branchId,
					date,
					recordedByPersonId: actor.personId
				}))
			)
		: [];
	const oldById = new Map(wanted.flatMap(({ old }) => (old ? [[old.id, old]] : [])));
	const changes = [
		...removed.map(({ id }) => ({
			id,
			action: 'removed',
			diff: diffChanges({ removed: false }, { removed: true })
		})),
		...saved.map(({ id, kind, categoryId, place, amount }) => {
			const old = oldById.get(id);
			return old
				? { id, action: 'updated', diff: diffChanges(old, { amount }) }
				: { id, action: 'created', diff: createdDiff({ kind, date, categoryId, place, amount }) };
		})
	];
	if (changes.length)
		await auditFinance(
			tx,
			actor,
			changes.map((change) => ({ entity: 'finance_entry' as const, branchId, ...change }))
		);
}
