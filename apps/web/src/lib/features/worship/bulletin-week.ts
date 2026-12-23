import { dateLocale } from '$lib/utils/locale';
import type { Bulletin } from '@grii/shared';

export function bulletinWeek(week: Bulletin['week']) {
	const end = new Date(week.to);
	const start = new Date(week.from);
	return new Intl.DateTimeFormat(dateLocale(), {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	}).formatRange(start, end);
}
