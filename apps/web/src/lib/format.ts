import { getLocale } from './paraglide/runtime.js';
import { m } from './paraglide/messages.js';

const birthDate = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' });

export function formatBirthDate(value: string) {
	return birthDate.format(new Date(value));
}

const clock = new Intl.DateTimeFormat(getLocale(), {
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});
const locale = getLocale();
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
	return m.history_dated({ date: day.format(date).replace(',', ''), time });
}
