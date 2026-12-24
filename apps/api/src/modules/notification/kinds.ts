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
