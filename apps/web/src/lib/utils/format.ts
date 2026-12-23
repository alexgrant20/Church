import { personInput, type PersonInput } from '@grii/shared';
import { getLocale } from '$lib/paraglide/runtime.js';
import { m } from '$lib/paraglide/messages.js';
import { dateLocale, formatClock } from './locale';

export function formatBirthDate(value: string) {
	return new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
		new Date(value)
	);
}

export function formatHistoryDate(date: Date, today = new Date()) {
	const time = formatClock(date);
	if (date.toDateString() === today.toDateString()) return m.history_today({ time });
	const yesterday = new Date(today);
	yesterday.setDate(today.getDate() - 1);
	if (date.toDateString() === yesterday.toDateString()) return m.history_yesterday({ time });
	const day = new Intl.DateTimeFormat(dateLocale(), {
		weekday: 'short',
		day: 'numeric',
		month: 'short'
	});
	return m.history_dated({ date: day.format(date), time });
}

export function personValue(field: keyof PersonInput, value: string | null | undefined) {
	if (!value) return m.missing_value();
	if (field === 'birthDate') return formatBirthDate(value);
	if (field === 'sex' || field === 'householdRelation') {
		const result = personInput.shape[field].safeParse(value);
		if (result.success) return m[result.data]();
	}
	return value;
}

type Place = {
	addressLine: string;
	countryCode: string;
	cityLabel?: string | null;
	provinceLabel?: string | null;
};

export function formatAddress({ addressLine, countryCode, cityLabel, provinceLabel }: Place) {
	const country = new Intl.DisplayNames([getLocale()], { type: 'region' }).of(countryCode);
	return [addressLine, cityLabel, provinceLabel, country].filter(Boolean).join(', ');
}
