import { z } from 'zod';
import { currencies, type Currency } from './money';

export const settingDefinitions = {
	'checkIn.opensMinutes': {
		schema: z
			.number('error_invalid')
			.int('error_invalid')
			.min(0, 'error_invalid')
			.max(240, 'error_invalid'),
		default: 60
	},
	'events.holdMinutes': {
		schema: z
			.number('error_invalid')
			.int('error_invalid')
			.min(5, 'error_invalid')
			.max(60, 'error_invalid'),
		default: 10
	},
	'payments.currency': {
		schema: z.enum(Object.keys(currencies) as Currency[], 'error_invalid'),
		default: 'IDR'
	},
	'payments.counterInstructions': {
		// PostgreSQL JSONB requires valid Unicode text without NUL.
		schema: z
			.string('error_invalid')
			.max(2000, 'error_invalid')
			.regex(/^[^\0\uD800-\uDFFF]*$/u, 'error_invalid'),
		default: ''
	}
} as const;

export type SettingKey = keyof typeof settingDefinitions;
export type SettingValue<K extends SettingKey> = z.output<(typeof settingDefinitions)[K]['schema']>;
const typedDefinitions: { [K in SettingKey]: { schema: z.ZodType<SettingValue<K>> } } =
	settingDefinitions;
export const settingKey = z.enum(Object.keys(settingDefinitions) as SettingKey[]);
export const setSettingInput = z.object({ value: z.unknown() });

export function settingValue<K extends SettingKey>(key: K): z.ZodType<SettingValue<K>> {
	return typedDefinitions[key].schema;
}

export const paymentAccountInput = z.object({
	branchId: z.uuid('error_invalid').nullable(),
	isProduction: z.boolean('error_invalid'),
	clientKey: z
		.string()
		.trim()
		.min(1, 'error_required')
		.max(200, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid'),
	serverKey: z
		.string()
		.trim()
		.refine((key) => key === '' || /^[\x21-\x7e]{5,200}$/.test(key), 'error_invalid')
		.optional()
});
