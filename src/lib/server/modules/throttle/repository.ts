import { sql } from 'drizzle-orm';
import { db } from '$lib/server/db/client';
import { registrationThrottles } from '$lib/server/db/schema';

// Dates are passed from JS as ISO strings so the window logic stays testable.
const at = (d: Date) => sql`${d.toISOString()}::timestamptz`;

// One atomic upsert per key: concurrent requests cannot slip past the limit.
// The table is named for its first user; keys carry a prefix per use.
export async function hitThrottle(keyHash: string, now: Date, windowMs: number): Promise<number> {
	const expired = sql`${registrationThrottles.windowStartedAt} < ${at(new Date(now.getTime() - windowMs))}`;
	const [row] = await db
		.insert(registrationThrottles)
		.values({ keyHash, count: 1, windowStartedAt: now })
		.onConflictDoUpdate({
			target: registrationThrottles.keyHash,
			set: {
				count: sql`case when ${expired} then 1 else least(${registrationThrottles.count} + 1, 1000) end`,
				windowStartedAt: sql`case when ${expired} then ${at(now)} else ${registrationThrottles.windowStartedAt} end`
			}
		})
		.returning({ count: registrationThrottles.count });
	return row.count;
}
