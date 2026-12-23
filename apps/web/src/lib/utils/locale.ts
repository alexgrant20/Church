import type { Locale as AnyLocale } from '@grii/shared';
import { getLocale, isLocale, type Locale } from '$lib/paraglide/runtime.js';

export const localeNames: Record<AnyLocale, { name: string; short: string }> = {
	id: { name: 'Indonesia', short: 'ID' },
	en: { name: 'English', short: 'EN' },
	'zh-Hans': { name: '简体中文', short: '简' },
	'zh-Hant': { name: '繁體中文', short: '繁' }
};

const staffLocales: readonly string[] = ['id', 'en'];

export function isStaffRoute(routeId: string | null) {
	return /^\/\((admin|door)\)/.test(routeId ?? '');
}

export function offeredOn(routeId: string | null, locale: string) {
	return !isStaffRoute(routeId) || staffLocales.includes(locale);
}

/** The chosen language, or Indonesian where that language is not offered. */
export function screenLocale(chosen: string, routeId: string | null): Locale {
	return isLocale(chosen) && offeredOn(routeId, chosen) ? chosen : 'id';
}

/** Dates put the day first in every language, as the design rules ask. */
export function dateLocale() {
	const locale = getLocale();
	return locale === 'en' ? 'en-GB' : locale;
}

/** The same rule inside a date or time field, where the locale gives the separators. */
export function segmentText(part: string, value: string) {
	return part === 'literal' ? value.replace('.', ':') : value;
}

/** Indonesian formatting would print 09.30, but times read 09:30 in every language. */
export function formatClock(value: string | Date, timeZone?: string) {
	return new Intl.DateTimeFormat('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone
	}).format(new Date(value));
}
