import type { Notification, NotificationData } from './kinds';
import type { Texts } from './texts';
import { formatMove, formatWhen } from './when';

type Line = { title: string; detail: string | null };

function movedDetail(data: NotificationData['preaching_changed'], { locale }: Texts) {
	const { from, to } = formatMove(data, locale);
	const day = to.slice(0, to.lastIndexOf(', ') + 2);
	return `${from} → ${from.startsWith(day) ? to.slice(day.length) : to} · ${data.branch}`;
}

/** What the bell shows, and what the email says unless it has more to tell. */
export function lineFor({ kind, data }: Notification, texts: Texts, now = new Date()): Line {
	const when = (at: string, timezone: string) => formatWhen(at, timezone, texts.locale);
	switch (kind) {
		case 'booking_confirmed':
			return { title: texts.bookingConfirmed(data.event), detail: null };
		case 'booking_offer':
			return {
				title: texts.placeFree(data.event),
				detail:
					now < new Date(data.holdUntil)
						? texts.completeBefore(when(data.holdUntil, data.timezone))
						: null
			};
		case 'preaching_changed':
			return { title: texts.preachingChanged, detail: movedDetail(data, texts) };
		case 'addition_approved':
			return { title: texts.additionApproved(data.name), detail: null };
		case 'addition_declined':
			return { title: texts.additionDeclined(data.name), detail: texts.reason(data.reason) };
	}
	const start = when(data.startsAt, data.timezone);
	if (kind === 'preaching_scheduled' && data.count > 1)
		return { title: texts.preachingScheduled, detail: texts.servicesFrom(data.count, start) };
	return {
		title: kind === 'preaching_scheduled' ? texts.preachingScheduled : texts.preachingRemoved,
		detail: [start, data.service, data.branch].join(' · ')
	};
}

/** The outbox holds one line of at most 255 characters; names and titles alone can be that long. */
export function mailSubject(title: string) {
	return [...title.replace(/\s+/g, ' ').trim()].slice(0, 255).join('');
}
