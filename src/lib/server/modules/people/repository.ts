import { sql } from 'drizzle-orm';
import { memberCodeCounters } from '$lib/server/db/schema';
import type { Transaction } from '$lib/server/db/client';

// One upsert hands out the number, so concurrent registrations never share one.
export async function bumpMemberCodeCounter(
	tx: Transaction,
	branchId: string,
	year: number
): Promise<number> {
	const [row] = await tx
		.insert(memberCodeCounters)
		.values({ branchId, year, lastNumber: 1 })
		.onConflictDoUpdate({
			target: [memberCodeCounters.branchId, memberCodeCounters.year],
			set: { lastNumber: sql`${memberCodeCounters.lastNumber} + 1` }
		})
		.returning({ lastNumber: memberCodeCounters.lastNumber });
	return row.lastNumber;
}
