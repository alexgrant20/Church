import { eq } from 'drizzle-orm';
import { db, type Transaction } from '$lib/server/db/client';
import { systemSettings } from '$lib/server/db/schema';

export async function findSetting(key: string, tx: Transaction | typeof db = db) {
	const [row] = await tx
		.select({ id: systemSettings.id, value: systemSettings.value })
		.from(systemSettings)
		.where(eq(systemSettings.key, key));
	return row;
}

export async function upsertSetting(
	tx: Transaction,
	key: string,
	value: unknown,
	personId: string | null
) {
	const set = { value, updatedByPersonId: personId, updatedAt: new Date() };
	const [row] = await tx
		.insert(systemSettings)
		.values({ key, ...set })
		.onConflictDoUpdate({ target: systemSettings.key, set })
		.returning({ id: systemSettings.id });
	return row;
}
