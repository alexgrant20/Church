import { currencies, settingValue, type SettingKey } from '@grii/shared';
import { api, call } from '$lib/api/api';
import { m } from '$lib/paraglide/messages.js';

export const settingsTitles = {
	'checkIn.opensMinutes': m.check_in_minutes,
	'events.holdMinutes': m.hold_minutes,
	'payments.currency': m.payment_currency,
	'payments.counterInstructions': m.counter_instructions
} satisfies Record<SettingKey, () => string>;

export const settingsHelp = {
	'checkIn.opensMinutes': m.check_in_minutes_help,
	'events.holdMinutes': m.hold_minutes_help,
	'payments.currency': m.payment_currency_help,
	'payments.counterInstructions': m.counter_instructions_help
} satisfies Record<SettingKey, () => string>;

export const currenciesForSelect = Object.keys(currencies).map((code) => ({
	value: code,
	label: code
}));
export const loadSettings = (branchId: string | null) =>
	call(api.settings.get({ query: { branchId: branchId ?? undefined } }));
export const loadPaymentAccounts = () => call(api['payment-accounts'].get());
export type PaymentAccount = Awaited<ReturnType<typeof loadPaymentAccounts>>[number];

export function numericSetting(key: SettingKey) {
	return key === 'checkIn.opensMinutes' || key === 'events.holdMinutes';
}

export function parseSetting(key: SettingKey, value: string) {
	return settingValue(key).safeParse(numericSetting(key) && value.trim() ? Number(value) : value);
}
