import { sql } from 'drizzle-orm';
import { index, jsonb, pgEnum, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { NotificationData, NotificationKind } from '../../modules/notification/kinds';
import { people } from './person';

export const notificationKind = pgEnum('notification_kind', [
	'booking_confirmed',
	'booking_offer',
	'preaching_scheduled',
	'preaching_changed',
	'preaching_removed',
	'addition_approved',
	'addition_declined'
]);

// Rows are really deleted after 90 days; the event they tell about stays in its own table.
export const notifications = pgTable(
	'notifications',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		personId: uuid()
			.notNull()
			.references(() => people.id),
		kind: notificationKind().notNull(),
		data: jsonb().$type<NotificationData[NotificationKind]>().notNull(),
		readAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		index().on(t.personId, t.id),
		index('notifications_unread')
			.on(t.personId)
			.where(sql`${t.readAt} is null`),
		index().on(t.createdAt)
	]
);
