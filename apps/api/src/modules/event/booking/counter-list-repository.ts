import { and, asc, eq, gt, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { branches, events } from '../../../db/schema';
import { branchScope, type EventScope } from '../setup/repository';

export function counterEventRows(
	scope: EventScope,
	now: Date,
	limit: number,
	cursor?: [string, string]
) {
	return db
		.select({
			id: events.id,
			title: events.title,
			branchName: branches.name,
			bookingClosesAt: events.bookingClosesAt
		})
		.from(events)
		.innerJoin(branches, and(eq(events.branchId, branches.id), isNull(branches.deletedAt)))
		.where(
			and(
				branchScope(scope),
				isNull(events.deletedAt),
				eq(events.status, 'published'),
				lte(events.bookingOpensAt, now),
				gt(events.bookingClosesAt, now),
				cursor
					? sql`(${events.bookingClosesAt}, ${events.id}) > (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
					: undefined
			)
		)
		.orderBy(asc(events.bookingClosesAt), asc(events.id))
		.limit(limit);
}
