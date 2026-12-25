import { addMonths, cashbookInput, type Currency } from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { ConflictError, NotFoundError, ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import { todayIn } from '../member/access';
import type { Actor } from '../scope/actor';
import { getSetting } from '../settings/service';
import { assertFinanceBranch } from './access';
import { auditFinance } from './audit';
import {
	findBranchBook,
	firstEntryDate,
	insertBook,
	lockBook,
	saveBook,
	type Cashbook,
	type LockedBook
} from './book-repository';

export const monthOf = (date: string) => date.slice(0, 7);

export async function branchBook(actor: Actor, branchId: string) {
	assertFinanceBranch(actor, branchId);
	const row = await findBranchBook(branchId);
	if (!row) throw new NotFoundError();
	return row;
}

export async function getFinance(actor: Actor, branchId: string) {
	const { timezone, book } = await branchBook(actor, branchId);
	return {
		book: book && {
			firstMonth: book.firstMonth,
			openingCash: book.openingCash,
			openingBank: book.openingBank,
			closedThrough: book.closedThrough
		},
		currency: (book?.currency ?? (await getSetting('payments.currency', branchId))) as Currency,
		today: todayIn(timezone)
	};
}

export async function lockFinanceBook(tx: Tx, actor: Actor, branchId: string) {
	assertFinanceBranch(actor, branchId);
	const book = await lockBook(tx, branchId);
	if (!book) throw new NotFoundError();
	return book;
}

export function assertOpenDate(book: LockedBook, date: string) {
	if (date > todayIn(book.timezone)) throw new ValidationError({ date: 'error_finance_future' });
	if (monthOf(date) < book.firstMonth)
		throw new ValidationError({ date: 'error_finance_before_start' });
	if (book.closedThrough && monthOf(date) <= book.closedThrough)
		throw new ValidationError({ date: 'error_finance_closed' });
}

export async function saveCashbook(actor: Actor, branchId: string, input: unknown) {
	const fields = cashbookInput.parse(input);
	const { timezone, book } = await branchBook(actor, branchId);
	if (fields.firstMonth > monthOf(todayIn(timezone)))
		throw new ValidationError({ firstMonth: 'error_finance_future' });
	const currency = await getSetting('payments.currency', branchId);
	await inTransaction(async (tx) => {
		if (book) return changeStart(tx, actor, branchId, fields);
		if (!(await insertBook(tx, { branchId, currency, ...fields }))) throw new ConflictError();
		await auditBook(tx, actor, branchId, 'started', createdDiff({ currency, ...fields }));
	});
	return getFinance(actor, branchId);
}

async function changeStart(tx: Tx, actor: Actor, branchId: string, fields: Partial<Cashbook>) {
	const before = await lockFinanceBook(tx, actor, branchId);
	if (before.closedThrough) throw new ConflictError('error_finance_closed');
	const first = await firstEntryDate(tx, branchId);
	if (first && fields.firstMonth! > monthOf(first))
		throw new ValidationError({ firstMonth: 'error_finance_has_entries' });
	const diff = diffChanges(before, fields);
	if (!Object.keys(diff).length) return;
	await saveBook(tx, branchId, fields);
	await auditBook(tx, actor, branchId, 'updated', diff);
}

export const canClose = (book: Cashbook, month: string, today: string) =>
	month === (book.closedThrough ? addMonths(book.closedThrough, 1) : book.firstMonth) &&
	month < monthOf(today);

export function closeMonth(actor: Actor, branchId: string, month: string) {
	return moveClosing(actor, branchId, 'closed', (book) => {
		if (!canClose(book, month, todayIn(book.timezone))) throw new ConflictError();
		return month;
	});
}

export function reopenMonth(actor: Actor, branchId: string, month: string) {
	return moveClosing(actor, branchId, 'reopened', (book) => {
		if (month !== book.closedThrough) throw new ConflictError();
		return month === book.firstMonth ? null : addMonths(month, -1);
	});
}

function moveClosing(
	actor: Actor,
	branchId: string,
	action: string,
	next: (book: LockedBook) => string | null
) {
	return inTransaction(async (tx) => {
		const before = await lockFinanceBook(tx, actor, branchId);
		const closedThrough = next(before);
		await saveBook(tx, branchId, { closedThrough });
		await auditBook(tx, actor, branchId, action, diffChanges(before, { closedThrough }));
		return { closedThrough };
	});
}

function auditBook(tx: Tx, actor: Actor, branchId: string, action: string, diff: object) {
	return auditFinance(tx, actor, [{ entity: 'cashbook', id: branchId, branchId, action, diff }]);
}
