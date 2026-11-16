import { z } from 'zod';

export const SETTINGS = {
	'household.adults_act_for_activated_adults': { schema: z.boolean(), default: true },
	'membership.family_tree_enabled': { schema: z.boolean(), default: true }
} as const;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]['schema']>;

const keys = Object.keys(SETTINGS) as [SettingKey, ...SettingKey[]];

// Every known setting is a boolean today; a form posts it as "true" / "false".
export const updateSettingSchema = z.object({
	key: z.enum(keys, { error: 'settings_error_unknown' }),
	value: z.stringbool({ error: 'settings_error_value' })
});
