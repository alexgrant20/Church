import { personInput, type PersonInput } from '@grii/shared';
import { getLocale } from '$lib/paraglide/runtime.js';
import { m } from '$lib/paraglide/messages.js';

const locale = getLocale();
const birthDate = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

export function formatBirthDate(value: string) {
	return birthDate.format(new Date(value));
}

const clock = new Intl.DateTimeFormat(locale, {
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});
const day = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
	weekday: 'short',
	day: 'numeric',
	month: 'short'
});

export function formatHistoryDate(date: Date, today = new Date()) {
	const time = clock.format(date);
	if (date.toDateString() === today.toDateString()) return m.history_today({ time });
	const yesterday = new Date(today);
	yesterday.setDate(today.getDate() - 1);
	if (date.toDateString() === yesterday.toDateString()) return m.history_yesterday({ time });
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

const regions = new Intl.DisplayNames([locale], { type: 'region' });

type Place = {
	addressLine: string;
	countryCode: string;
	cityLabel?: string | null;
	provinceLabel?: string | null;
};

export function formatAddress({ addressLine, countryCode, cityLabel, provinceLabel }: Place) {
	return [addressLine, cityLabel, provinceLabel, regions.of(countryCode)]
		.filter(Boolean)
		.join(', ');
}
