import { financePlaces, type FinancePlace } from '@grii/shared';
import type { entryTotals, eventTotals } from './summary-repository';

type EntryTotal = Awaited<ReturnType<typeof entryTotals>>[number];
type EventTotal = Awaited<ReturnType<typeof eventTotals>>[number];
type Line = { id: string; name: string; amount: number };
type Balance = { opening: number; in: number; out: number; moved: number; closing: number };

export function summarize(
	start: Record<FinancePlace, number>,
	entries: EntryTotal[],
	events: EventTotal[]
) {
	const places = Object.fromEntries(
		financePlaces.map((place) => [
			place,
			{ opening: start[place], in: 0, out: 0, moved: 0, closing: start[place] }
		])
	) as Record<FinancePlace, Balance>;
	const add = (
		place: FinancePlace,
		column: 'in' | 'out' | 'moved',
		amount: number,
		inMonth: boolean
	) => {
		const change = column === 'out' ? -amount : amount;
		places[place].closing += change;
		if (inMonth) places[place][column] += amount;
		else places[place].opening += change;
	};
	const lines = { income: new Map<string, Line>(), expenses: new Map<string, Line>() };
	const addLine = (list: Map<string, Line>, id: string, name: string, amount: number) => {
		const line = list.get(id) ?? { id, name, amount: 0 };
		list.set(id, { ...line, amount: line.amount + amount });
	};
	for (const { kind, place, toPlace, categoryId, categoryName, amount, inMonth } of entries) {
		if (kind === 'transfer') {
			add(place, 'moved', -amount, inMonth);
			add(toPlace!, 'moved', amount, inMonth);
			continue;
		}
		const expense = kind === 'expense';
		add(place, expense ? 'out' : 'in', amount, inMonth);
		if (inMonth)
			addLine(expense ? lines.expenses : lines.income, categoryId!, categoryName!, amount);
	}
	const eventLines = new Map<string, Line>();
	for (const { place, eventId, title, amount, inMonth } of events) {
		// A refund is a negative payment, so it lowers what came in.
		add(place, 'in', amount, inMonth);
		if (inMonth) addLine(eventLines, eventId, title, amount);
	}
	return {
		places,
		income: [...lines.income.values()],
		expenses: [...lines.expenses.values()],
		events: [...eventLines.values()]
	};
}
