import { getLocale } from '$lib/paraglide/runtime.js';
import type { Bulletin } from '@grii/shared';

export function bulletinWeek(week: Bulletin['week']) {
	const end = new Date(week.to);
	const start = new Date(end);
	start.setUTCDate(end.getUTCDate() - 6);
	const locale = getLocale();
	return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	}).formatRange(start, end);
}
