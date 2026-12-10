import type { Tx } from '../../db/client';
import {
	settingDefinitions,
	settingKey,
	settingValue,
	type SettingKey,
	type SettingValue
} from '@grii/shared';
import { ValidationError } from '../../errors';
import { createdDiff, diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { getBranch } from '../branch/service';
import type { Actor } from '../scope/actor';
import { assertBranchInScope, requireSuperadmin } from '../scope/scope';
import {
	insertSetting,
	inTransaction,
	lockSetting,
	readSettings,
	findLiveSetting,
	removeSetting,
	type SettingRow
} from './repository';

type Source = 'branch' | 'church' | 'default';
type Resolved<K extends SettingKey> = { value: SettingValue<K>; source: Source };
type ResolvedSettings = { [K in SettingKey]: Resolved<K> };
const warnedRows = new Set<string>();

function resolveSetting<K extends SettingKey>(key: K, rows: SettingRow[]): Resolved<K> {
	const matching = rows.filter((row) => row.key === key);
	for (const source of ['branch', 'church'] as const) {
		const row = matching.find((row) => (row.branchId === null) === (source === 'church'));
		if (!row) continue;
		const result = settingValue(key).safeParse(row.value);
		if (result.success) return { value: result.data, source };
		if (!warnedRows.has(row.id)) {
			warnedRows.add(row.id);
			console.warn('Ignoring an invalid stored setting', { key, branchId: row.branchId });
		}
	}
	return { value: settingDefinitions[key].default as SettingValue<K>, source: 'default' };
}

export async function getSetting<K extends SettingKey>(
	key: K,
	branchId: string,
	tx?: Tx
): Promise<SettingValue<K>> {
	return resolveSetting(key, await readSettings(branchId, key, tx)).value;
}

export async function getSettingsByBranch<K extends SettingKey>(
	key: K,
	branchIds: string[],
	tx?: Tx
) {
	const ids = [...new Set(branchIds)];
	if (ids.length === 0) return new Map<string, SettingValue<K>>();
	const rows = await readSettings(ids, key, tx);
	const byBranch = Map.groupBy(rows, ({ branchId }) => branchId);
	const church = byBranch.get(null) ?? [];
	return new Map(
		ids.map((id) => [id, resolveSetting(key, [...(byBranch.get(id) ?? []), ...church]).value])
	);
}

export async function getSettings(branchId: string | null): Promise<ResolvedSettings> {
	const rows = await readSettings(branchId);
	return Object.fromEntries(
		settingKey.options.map((key) => [key, resolveSetting(key, rows)])
	) as ResolvedSettings;
}

async function authorizeScope(actor: Actor, branchId: string | null) {
	if (branchId === null) return requireSuperadmin(actor);
	assertBranchInScope(actor, branchId);
	await getBranch(actor, branchId);
}

export async function getSettingsForStaff(actor: Actor, branchId: string | null) {
	await authorizeScope(actor, branchId);
	return getSettings(branchId);
}

export async function setSetting(
	actor: Actor,
	name: string,
	branchId: string | null,
	input: unknown
) {
	const key = settingKey.parse(name);
	await authorizeScope(actor, branchId);
	const parsed = settingValue(key).safeParse(input);
	if (!parsed.success) throw new ValidationError({ value: 'error_invalid' });
	const value = parsed.data;
	return inTransaction(async (tx) => {
		await lockSetting(tx, key, branchId);
		const source = branchId === null ? ('church' as const) : ('branch' as const);
		const current = await findLiveSetting(tx, key, branchId);
		const diff = current
			? diffChanges({ value: current.value }, { value })
			: createdDiff({ value });
		if (current && !Object.keys(diff).length) return { value, source };
		await removeSetting(tx, key, branchId);
		const row = await insertSetting(tx, key, branchId, value);
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'setting.set',
			entityType: 'setting',
			entityId: row.id,
			branchId,
			diff
		});
		return { value, source };
	});
}

export async function resetSetting(actor: Actor, name: string, branchId: string | null) {
	const key = settingKey.parse(name);
	await authorizeScope(actor, branchId);
	await inTransaction(async (tx) => {
		await lockSetting(tx, key, branchId);
		const before = await removeSetting(tx, key, branchId);
		if (!before) return;
		await recordAudit(tx, {
			actorPersonId: actor.personId,
			action: 'setting.reset',
			entityType: 'setting',
			entityId: before.id,
			branchId,
			diff: diffChanges({ value: before.value }, { value: null })
		});
	});
	return { ok: true };
}
