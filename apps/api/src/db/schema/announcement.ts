import { sql } from 'drizzle-orm';
import {
	check,
	date,
	index,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { branches } from './branch';
import { updatedAt } from './columns';

export const announcements = pgTable(
	'announcements',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		title: varchar({ length: 200 }).notNull(),
		body: text().notNull(),
		eventDate: date(),
		linkUrl: varchar({ length: 500 }),
		showFrom: date().notNull(),
		showUntil: date().notNull(),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestamp({ withTimezone: true })
	},
	(t) => [
		index().on(t.branchId, t.showUntil.desc(), t.id),
		check('announcements_show_order', sql`${t.showUntil} >= ${t.showFrom}`),
		check('announcements_link_https', sql`${t.linkUrl} is null or ${t.linkUrl} like 'https://%'`)
	]
);

export const announcementBranches = pgTable(
	'announcement_branches',
	{
		announcementId: uuid()
			.notNull()
			.references(() => announcements.id),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		deletedAt: timestamp({ withTimezone: true })
	},
	(t) => [primaryKey({ columns: [t.announcementId, t.branchId] }), index().on(t.branchId)]
);
