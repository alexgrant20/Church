import { db } from '$lib/server/db/client';
import { errorLogs } from '$lib/server/db/schema';

export async function insertErrorLog(row: typeof errorLogs.$inferInsert) {
	await db.insert(errorLogs).values(row);
}
