import { sql } from 'drizzle-orm';
import {
	boolean,
	char,
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	primaryKey,
	smallint,
	text,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { branches } from './branch';
import { eventId, eventTimestamps, instant } from './event-columns';

export const eventAudience = pgEnum('event_audience', ['public', 'members']);
export const eventStatus = pgEnum('event_status', ['draft', 'published']);

export const events = pgTable(
	'events',
	{
		id: eventId(),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		title: varchar({ length: 200 }).notNull(),
		description: text().notNull(),
		location: varchar({ length: 200 }).notNull(),
		currency: char({ length: 3 }).notNull(),
		audience: eventAudience().notNull().default('public'),
		quota: integer(),
		maxPeoplePerBooking: smallint().notNull().default(10),
		oneBookingPerPerson: boolean().notNull().default(true),
		namesRequired: boolean().notNull().default(true),
		askAddress: boolean().notNull().default(false),
		heldCount: integer().notNull().default(0),
		bookingOpensAt: instant().notNull(),
		bookingClosesAt: instant().notNull(),
		status: eventStatus().notNull().default('draft'),
		...eventTimestamps()
	},
	(t) => [
		index().on(t.branchId, t.bookingClosesAt, t.id),
		check('events_booking_order', sql`${t.bookingClosesAt} > ${t.bookingOpensAt}`)
	]
);

export const eventBranches = pgTable(
	'event_branches',
	{
		eventId: uuid()
			.notNull()
			.references(() => events.id),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		...eventTimestamps()
	},
	(t) => [primaryKey({ columns: [t.eventId, t.branchId] }), index().on(t.branchId)]
);
