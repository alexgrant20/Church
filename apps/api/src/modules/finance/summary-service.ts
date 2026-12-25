import { monthOf } from '@grii/shared';
import { NotFoundError } from '../../errors';
import { todayIn } from '../member/access';
import type { Actor } from '../scope/actor';
import { branchBook, canClose } from './book-service';
import { monthRange } from './entry-service';
import { summarize } from './summary';
import { entryTotals, eventTotals } from './summary-repository';

export async function getMonth(actor: Actor, branchId: string, month: string) {
	const { timezone, book } = await branchBook(actor, branchId);
	const today = todayIn(timezone);
	if (!book || month < book.firstMonth || month > monthOf(today)) throw new NotFoundError();
	const range = monthRange(month);
	const [entries, events] = await Promise.all([
		entryTotals(branchId, range),
		eventTotals({ ...book, timezone }, range)
	]);
	const counted = events.filter(({ currency }) => currency === book.currency);
	return {
		closed: !!book.closedThrough && month <= book.closedThrough,
		canClose: canClose(book, month, today),
		canReopen: month === book.closedThrough,
		otherCurrency: events.some(({ inMonth, currency }) => inMonth && currency !== book.currency),
		...summarize({ cash: book.openingCash, bank: book.openingBank, midtrans: 0 }, entries, counted)
	};
}
