import type { Texts } from './texts';

type Spot = { startsAt: string; endsAt: string };

/** What each kind stores: only the facts its line shows, and the id of the page it opens. */
export type NotificationData = {
	booking_confirmed: { bookingId: string; event: string };
	booking_offer: { bookingId: string; event: string; holdUntil: string; timezone: string };
	preaching_scheduled: {
		serviceId: string;
		count: number;
		startsAt: string;
		service: string;
		branch: string;
		timezone: string;
	};
	preaching_changed: {
		serviceId: string;
		before: Spot;
		after: Spot;
		branch: string;
		timezone: string;
	};
	preaching_removed: { startsAt: string; service: string; branch: string; timezone: string };
	addition_approved: { name: string };
	addition_declined: { name: string; reason: string };
};

export type NotificationKind = keyof NotificationData;

export type Notification = {
	[K in NotificationKind]: { kind: K; data: NotificationData[K] };
}[NotificationKind];

export type Line = { title: string; detail: string | null };

export type Lines = { [K in NotificationKind]: (data: NotificationData[K], now: Date) => Line };

export function lineFor({ kind, data }: Notification, texts: Texts, now = new Date()) {
	// TypeScript cannot see that a kind and its data belong together once they are taken apart.
	const line = texts.lines[kind] as (data: NotificationData[NotificationKind], now: Date) => Line;
	return line(data, now);
}

/** The outbox holds one line of at most 255 characters; names and titles alone can be that long. */
export function mailSubject(title: string) {
	return [...title.replace(/\s+/g, ' ').trim()].slice(0, 255).join('');
}
