import type { FinancePlace } from '@grii/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { bookings, events, financeCategories, financeEntries, payments } from '../../db/schema';

const total = (column: typeof payments.amount | typeof financeEntries.amount) =>
	sql<number>`sum(${column})`.mapWith(Number);

/** Totals before the month and inside it, so one read gives both the opening and the month. */
export function entryTotals(branchId: string, [from, until]: [string, string]) {
	const inMonth = sql<boolean>`${financeEntries.date} >= ${from}`;
	return db
		.select({
			inMonth,
			kind: financeEntries.kind,
			place: financeEntries.place,
			toPlace: financeEntries.toPlace,
			categoryId: financeEntries.categoryId,
			categoryName: financeCategories.name,
			amount: total(financeEntries.amount)
		})
		.from(financeEntries)
		.leftJoin(financeCategories, eq(financeCategories.id, financeEntries.categoryId))
		.where(
			and(
				eq(financeEntries.branchId, branchId),
				isNull(financeEntries.deletedAt),
				sql`${financeEntries.date} < ${until}`
			)
		)
		.groupBy(
			sql`1`,
			financeEntries.kind,
			financeEntries.place,
			financeEntries.toPlace,
			financeEntries.categoryId,
			financeCategories.name
		)
		.orderBy(financeEntries.kind, financeEntries.categoryId);
}

/** Money of removed events and bookings still counts: the church did receive it. */
export function eventTotals(
	{ branchId, timezone, firstMonth }: { branchId: string; timezone: string; firstMonth: string },
	[from, until]: [string, string]
) {
	const startOf = (day: string) => sql`(${day}::date::timestamp at time zone ${timezone})`;
	const inMonth = sql<boolean>`${payments.paidAt} >= ${startOf(from)}`;
	return db
		.select({
			inMonth,
			eventId: events.id,
			title: events.title,
			currency: events.currency,
			place: sql<FinancePlace>`case when ${payments.provider} = 'midtrans' then 'midtrans'
				when ${payments.method} = 'cash' then 'cash' else 'bank' end`,
			amount: total(payments.amount)
		})
		.from(payments)
		.innerJoin(bookings, eq(bookings.id, payments.bookingId))
		.innerJoin(events, eq(events.id, bookings.eventId))
		.where(
			and(
				eq(events.branchId, branchId),
				eq(payments.status, 'paid'),
				isNull(payments.deletedAt),
				sql`${payments.paidAt} >= ${startOf(firstMonth + '-01')}`,
				sql`${payments.paidAt} < ${startOf(until)}`
			)
		)
		.groupBy(sql`1`, events.id, sql`5`)
		.orderBy(events.id);
}
