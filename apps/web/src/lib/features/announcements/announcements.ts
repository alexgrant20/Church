import { api, call } from '$lib/api/api';
import { dateLocale } from '$lib/utils/locale';

export function loadAnnouncements(id: string, cursor: string | null) {
	return call(
		api.branches({ id }).announcements.get({ query: { cursor: cursor ?? undefined, limit: 50 } })
	);
}

export type Announcement = Awaited<ReturnType<typeof loadAnnouncements>>['items'][number];

export function announcementDates(from: string, until?: string) {
	const formatter = new Intl.DateTimeFormat(dateLocale(), {
		dateStyle: 'medium',
		timeZone: 'UTC'
	});
	return until
		? formatter.formatRange(new Date(from), new Date(until))
		: formatter.format(new Date(from));
}
