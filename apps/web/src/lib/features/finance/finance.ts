import type { FinanceCategoryKind, FinanceEntryKind, FinancePlace } from '@grii/shared';
import { api, call } from '$lib/api/api';
import { m } from '$lib/paraglide/messages.js';
import { dateLocale } from '$lib/utils/locale';

export const financeApi = (id: string) => api.branches({ id }).finance;
export const entryApi = (id: string) => api['finance-entries']({ id });

export const getFinance = (branchId: string) => call(financeApi(branchId).get());
export type Finance = Awaited<ReturnType<typeof getFinance>>;

export const getMonth = (branchId: string, month: string) =>
	call(financeApi(branchId).months({ month }).get());
export type MonthReport = Awaited<ReturnType<typeof getMonth>>;

export const getOfferings = (branchId: string, date: string) =>
	call(financeApi(branchId).offerings({ date }).get());
export type OfferingDay = Awaited<ReturnType<typeof getOfferings>>;

export const loadEntries = (
	branchId: string,
	month: string,
	kind: FinanceEntryKind | undefined,
	cursor: string | null
) =>
	call(
		financeApi(branchId).entries.get({
			query: { month, kind, cursor: cursor ?? undefined, limit: 50 }
		})
	);
export type Entry = Awaited<ReturnType<typeof loadEntries>>['items'][number];

export const getCategories = async () => (await call(api['finance-categories'].get())).items;
export type Category = Awaited<ReturnType<typeof getCategories>>[number];

export type OpenSheet = { kind: 'offerings'; date?: string } | { kind: 'entry'; entry?: Entry };

export const placeLabels: Record<FinancePlace, () => string> = {
	cash: m.finance_cash,
	bank: m.finance_bank,
	midtrans: m.finance_midtrans
};

export const categoryKindLabels: Record<FinanceCategoryKind, () => string> = {
	offering: m.finance_offerings,
	income: m.finance_income,
	expense: m.finance_expenses
};

const formatDay = (date: string, options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat(dateLocale(), { ...options, timeZone: 'UTC' }).format(new Date(date));

export const monthLabel = (month: string) =>
	formatDay(month + '-01', { month: 'long', year: 'numeric' });
export const dayLabel = (date: string) => formatDay(date, { dateStyle: 'medium' });
