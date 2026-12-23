import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime.js';
import { dateLocale, formatClock } from '$lib/utils/locale';

export type Density = 'staff' | 'member';
type ServiceLanguage = 'id' | 'en' | 'zh';

export type ServiceSpeaker = { name: string; photoUrl?: string | null; visiting: boolean };
export type ServiceCardData = {
	startsAt: string | Date;
	endsAt: string | Date;
	name: string;
	location: string | null;
	language: ServiceLanguage;
	speaker: ServiceSpeaker | null;
};

const languageNames = {
	id: m.language_indonesian,
	en: m.language_english,
	zh: m.language_mandarin
};

export function serviceLanguage(language: ServiceLanguage) {
	return languageNames[language]();
}

export function serviceDay(value: string | Date, timeZone: string, full = false) {
	return new Intl.DateTimeFormat(dateLocale(), {
		weekday: full ? 'long' : 'short',
		day: 'numeric',
		month: full ? 'long' : 'short',
		timeZone
	}).format(new Date(value));
}

export function serviceHours(startsAt: string | Date, endsAt: string | Date, timeZone: string) {
	return m.service_time_range({
		start: formatClock(startsAt, timeZone),
		end: formatClock(endsAt, timeZone)
	});
}

/** Start and end; an event session can end on a later day than it starts. */
export function sessionTime(startsAt: string | Date, endsAt: string | Date, timeZone: string) {
	const day = serviceDay(startsAt, timeZone);
	const lastDay = serviceDay(endsAt, timeZone);
	if (day === lastDay)
		return m.event_date_time({ day, time: serviceHours(startsAt, endsAt, timeZone) });
	return m.time_span({
		start: m.event_date_time({ day, time: formatClock(startsAt, timeZone) }),
		end: m.event_date_time({ day: lastDay, time: formatClock(endsAt, timeZone) })
	});
}

export function serviceClock(value: string | Date, timeZone: string) {
	return formatClock(value, timeZone);
}

export function staffServiceHours(
	startsAt: string | Date,
	endsAt: string | Date,
	timezone: string,
	viewerZone?: string | null
) {
	const time = serviceHours(startsAt, endsAt, timezone);
	if (timezone === viewerZone) return time;
	const zone =
		timezone === 'Asia/Jakarta'
			? m.timezone_wib()
			: timezone === 'Asia/Makassar'
				? m.timezone_wita()
				: timezone === 'Asia/Jayapura'
					? m.timezone_wit()
					: new Intl.DateTimeFormat(getLocale(), { timeZone: timezone, timeZoneName: 'short' })
							.formatToParts(new Date(startsAt))
							.find((part) => part.type === 'timeZoneName')?.value;
	return zone ? m.service_time_zone({ time, zone }) : time;
}
