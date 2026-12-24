import type { Locale, notificationListQuery } from '@grii/shared';
import type { z } from 'zod';
import { openSermons } from '../schedule/sermon/service';
import type { Actor } from '../scope/actor';
import type { Notification } from './kinds';
import { lineFor } from './line';
import { notificationPage } from './repository';
import { textsFor } from './texts';

/** The page a line opens, or null when its reader may not open one. */
export function pathFor(
	{ kind, data }: Notification,
	roles: Actor['roles'],
	openServices: Set<string>
): string | null {
	const has = (...names: string[]) => roles.some(({ role }) => names.includes(role));
	switch (kind) {
		case 'booking_confirmed':
		case 'booking_offer':
			return '/bookings/' + data.bookingId;
		case 'addition_approved':
		case 'addition_declined':
			return '/me';
		case 'preaching_removed':
			return null;
		case 'preaching_scheduled':
			// Several services open the list, which only pastors have.
			if (data.count > 1) return has('pastor') ? '/my-services' : null;
	}
	return has('superadmin', 'branch_admin', 'pastor') && openServices.has(data.serviceId)
		? '/my-services/' + data.serviceId
		: null;
}

export async function listNotifications(
	actor: Actor,
	query: z.output<typeof notificationListQuery>,
	locale: Locale
) {
	const page = await notificationPage(actor.personId, query);
	const rows = page.items.map(({ id, readAt, createdAt, kind, data }) => ({
		id,
		read: readAt !== null,
		createdAt: createdAt.toISOString(),
		notification: { kind, data } as Notification
	}));
	// A Service may have been removed or given to someone else since the line was written.
	const openServices = await openSermons(
		actor,
		rows.flatMap(({ notification }) =>
			'serviceId' in notification.data ? [notification.data.serviceId] : []
		)
	);
	const texts = textsFor(locale);
	return {
		items: rows.map(({ notification, ...row }) => ({
			...row,
			...lineFor(notification, texts),
			path: pathFor(notification, actor.roles, openServices)
		})),
		nextCursor: page.nextCursor
	};
}
