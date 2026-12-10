import type { SettingKey } from '@grii/shared';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { settings } from '../../db/schema';

export { inTransaction } from '../../db/client';

export type SettingRow = Pick<typeof settings.$inferSelect, 'id' | 'key' | 'branchId' | 'value'>;

const columns = {
	id: settings.id,
	key: settings.key,
	branchId: settings.branchId,
	value: settings.value
};

export function readSettings(
	branchId: string | string[] | null,
	key?: SettingKey,
	tx?: Tx
): Promise<SettingRow[]> {
	const church = isNull(settings.branchId);
	const branch = Array.isArray(branchId)
		? inArray(settings.branchId, branchId)
		: eq(settings.branchId, branchId ?? '');
	return (tx ?? db)
		.select(columns)
		.from(settings)
		.where(
			and(
				isNull(settings.deletedAt),
				key === undefined ? undefined : eq(settings.key, key),
				branchId === null ? church : or(church, branch)
			)
		);
}

export async function lockSetting(tx: Tx, key: string, branchId: string | null) {
	await tx.execute(
		sql`select pg_advisory_xact_lock(hashtext(${key} || coalesce(${branchId}::uuid::text, '')))`
	);
}

function liveRow(key: SettingKey, branchId: string | null) {
	return and(
		eq(settings.key, key),
		branchId === null ? isNull(settings.branchId) : eq(settings.branchId, branchId),
		isNull(settings.deletedAt)
	);
}

export async function findLiveSetting(tx: Tx, key: SettingKey, branchId: string | null) {
	const [row] = await tx.select(columns).from(settings).where(liveRow(key, branchId));
	return row;
}

export async function removeSetting(tx: Tx, key: SettingKey, branchId: string | null) {
	const now = new Date();
	const [removed] = await tx
		.update(settings)
		.set({ deletedAt: now, updatedAt: now })
		.where(liveRow(key, branchId))
		.returning(columns);
	return removed;
}

export async function insertSetting(
	tx: Tx,
	key: SettingKey,
	branchId: string | null,
	value: unknown
) {
	const [row] = await tx.insert(settings).values({ key, branchId, value }).returning(columns);
	return row;
}
