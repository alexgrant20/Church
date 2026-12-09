import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime.js';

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
	const locale = getLocale();
	return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
		weekday: full ? 'long' : 'short',
		day: 'numeric',
		month: full ? 'long' : 'short',
		timeZone
	}).format(new Date(value));
}

export function serviceHours(startsAt: string | Date, endsAt: string | Date, timeZone: string) {
	const clock = new Intl.DateTimeFormat(getLocale(), {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone
	});
	return m.service_time_range({
		start: clock.format(new Date(startsAt)),
		end: clock.format(new Date(endsAt))
	});
}

export function serviceClock(value: string | Date, timeZone: string) {
	return new Intl.DateTimeFormat(getLocale(), {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone
	}).format(new Date(value));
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
