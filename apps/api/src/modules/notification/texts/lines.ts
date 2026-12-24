import type { NotificationData } from '../kinds';
import { formatMove, formatWhen, type TextLocale } from '../when';

// The parts of a line that read the same in every language but for the date.

export function preachingSpot(data: NotificationData['preaching_removed'], locale: TextLocale) {
	return [formatWhen(data.startsAt, data.timezone, locale), data.service, data.branch].join(' · ');
}

export function preachingMove(data: NotificationData['preaching_changed'], locale: TextLocale) {
	const { from, to } = formatMove(data, locale);
	const day = to.slice(0, to.lastIndexOf(', ') + 2);
	return `${from} → ${from.startsWith(day) ? to.slice(day.length) : to} · ${data.branch}`;
}
