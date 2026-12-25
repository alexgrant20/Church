import { z } from 'zod';
import { branchUpdateInput } from './branch';
import { eventText } from './event';

export const financePlaces = ['cash', 'bank', 'midtrans'] as const;
export type FinancePlace = (typeof financePlaces)[number];
export const financeCategoryKinds = ['offering', 'income', 'expense'] as const;
export type FinanceCategoryKind = (typeof financeCategoryKinds)[number];
export const financeEntryKinds = [...financeCategoryKinds, 'transfer'] as const;
export type FinanceEntryKind = (typeof financeEntryKinds)[number];

const id = z.uuid('error_invalid');
const date = z.iso.date('error_invalid');
const opening = z.int('error_invalid').min(0, 'error_invalid');
const amount = z.int('error_invalid').positive('error_invalid');
const place = z.enum(financePlaces, 'error_required');
const note = eventText(300).nullish();

export const financeMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'error_invalid');

export const monthOf = (date: string) => date.slice(0, 7);

export function addMonths(month: string, count: number) {
	const [year, number] = month.split('-').map(Number);
	return new Date(Date.UTC(year, number - 1 + count)).toISOString().slice(0, 7);
}

export const cashbookInput = z.object({
	firstMonth: financeMonth,
	openingCash: opening,
	openingBank: opening
});

export const financeCategoryInput = z.object({
	kind: z.enum(financeCategoryKinds, 'error_invalid'),
	name: eventText(80)
});
export const financeCategoryPatch = financeCategoryInput
	.pick({ name: true })
	.extend({ archived: z.boolean('error_invalid') })
	.partial();

// Null means nothing was received; the amount of that category and place is then removed.
const received = amount.nullable();
export const offeringsInput = z.object({
	version: z.string('error_invalid'),
	amounts: z
		.array(z.object({ categoryId: id, cash: received, bank: received }), 'error_invalid')
		.max(200, 'error_invalid')
		.refine(
			(amounts) => new Set(amounts.map(({ categoryId }) => categoryId)).size === amounts.length,
			'error_invalid'
		)
});

const categorized = z.object({ date, categoryId: id, amount, place, note });
export const financeEntryInput = z
	.discriminatedUnion(
		'kind',
		[
			categorized.extend({ kind: z.literal('income') }),
			categorized.extend({ kind: z.literal('expense') }),
			z.object({ kind: z.literal('transfer'), date, amount, place, toPlace: place, note })
		],
		'error_invalid'
	)
	.refine((entry) => entry.kind !== 'transfer' || entry.place !== entry.toPlace, {
		path: ['toPlace'],
		message: 'error_finance_same_place'
	});
export type FinanceEntryInput = z.output<typeof financeEntryInput>;
export const financeEntryVersion = branchUpdateInput.pick({ updatedAt: true });

export const financeEntryQuery = z.object({
	month: financeMonth,
	kind: z.enum(financeEntryKinds, 'error_invalid').optional(),
	cursor: z
		.string('error_invalid')
		.transform((value) => value.split('/'))
		.pipe(z.tuple([date, id], 'error_invalid'))
		.optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});

export const financeMonthInput = z.object({ month: financeMonth });
export const financeMonthParams = z.object({ id, month: financeMonth });
export const financeDayParams = z.object({ id, date });
