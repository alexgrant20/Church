import { db, type Transaction } from '$lib/server/db/client';
import { getContext } from '$lib/server/context';
import { ForbiddenError, ValidationError } from '$lib/server/errors';
import { recordAudit } from '$lib/server/modules/audit/service';
import { scopeFor } from '$lib/server/modules/branch/access';
import * as repo from './repository';
import { SETTINGS, updateSettingSchema, type SettingKey, type SettingValue } from './schema';

export async function getSetting<K extends SettingKey>(
	key: K,
	tx?: Transaction
): Promise<SettingValue<K>> {
	const row = await repo.findSetting(key, tx);
	// A wrong stored type throws: silently using the default would hide a broken switch.
	const value = row ? SETTINGS[key].schema.parse(row.value) : SETTINGS[key].default;
	return value as SettingValue<K>;
}

const requireSuperadmin = () => scopeFor(['superadmin']);

export function canEditSettings(): boolean {
	try {
		requireSuperadmin();
		return true;
	} catch (err) {
		if (err instanceof ForbiddenError) return false;
		throw err;
	}
}

export async function familyTreeSettings() {
	requireSuperadmin();
	return { familyTreeEnabled: await getSetting('membership.family_tree_enabled') };
}

export async function updateSetting(input: unknown): Promise<void> {
	requireSuperadmin();
	const parsed = updateSettingSchema.safeParse(input);
	if (!parsed.success) throw new ValidationError('Invalid setting', parsed.error.issues);
	const { key, value } = parsed.data;
	await db.transaction(async (tx) => {
		const before = await getSetting(key, tx);
		if (before === value) return;
		const row = await repo.upsertSetting(tx, key, value, getContext().personId);
		await recordAudit(tx, {
			action: 'setting.changed',
			entityType: 'system_setting',
			entityId: row.id,
			branchId: null,
			diff: { value: { before, after: value } }
		});
	});
}
