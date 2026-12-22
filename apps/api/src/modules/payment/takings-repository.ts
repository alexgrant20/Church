import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Currency } from '@grii/shared';
import { db } from '../../db/client';
import { bookings, branches, events, payments } from '../../db/schema';

export function takingsRows(personId: string, scope: 'all' | string[], date?: string) {
	const sum = (method: string) =>
		sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.method} = ${method}), 0)`.mapWith(
			Number
		);
	const day = date
		? sql`(${date}::date)`
		: sql`(current_timestamp at time zone ${branches.timezone})::date`;
	return db
		.select({
			branchId: branches.id,
			branchName: branches.name,
			currency: sql<Currency>`${events.currency}`,
			cash: sum('cash'),
			qris: sum('qris'),
			transfer: sum('transfer'),
			count: sql<number>`count(distinct ${bookings.id})::int`
		})
		.from(payments)
		.innerJoin(bookings, and(eq(bookings.id, payments.bookingId), isNull(bookings.deletedAt)))
		.innerJoin(events, and(eq(events.id, bookings.eventId), isNull(events.deletedAt)))
		.innerJoin(branches, and(eq(branches.id, events.branchId), isNull(branches.deletedAt)))
		.where(
			and(
				eq(payments.recordedByPersonId, personId),
				eq(payments.status, 'paid'),
				eq(payments.provider, 'counter'),
				gt(payments.amount, 0),
				isNull(payments.deletedAt),
				scope === 'all' ? undefined : inArray(events.branchId, scope),
				sql`${payments.paidAt} >= ((${day})::timestamp at time zone ${branches.timezone})`,
				sql`${payments.paidAt} < ((${day} + 1)::timestamp at time zone ${branches.timezone})`
			)
		)
		.groupBy(branches.id, events.currency)
		.orderBy(branches.name, branches.id, events.currency);
}
