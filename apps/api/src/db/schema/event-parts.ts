import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	smallint,
	text,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { events } from './event';
import { eventId, eventTimestamps, instant } from './event-columns';

const owner = () =>
	uuid()
		.notNull()
		.references(() => events.id);

export const eventQuestionKind = pgEnum('event_question_kind', ['text', 'choice', 'yes_no']);

export const eventAddOns = pgTable(
	'event_add_ons',
	{
		id: eventId(),
		eventId: owner(),
		name: varchar({ length: 200 }).notNull(),
		price: bigint({ mode: 'number' }).notNull(),
		stock: integer(),
		heldCount: integer().notNull().default(0),
		choices: text().array(),
		sort: smallint().notNull().default(0),
		...eventTimestamps()
	},
	(t) => [index().on(t.eventId)]
);

export const eventQuestions = pgTable(
	'event_questions',
	{
		id: eventId(),
		eventId: owner(),
		label: varchar({ length: 200 }).notNull(),
		kind: eventQuestionKind().notNull(),
		choices: text().array(),
		required: boolean().notNull().default(false),
		perPerson: boolean().notNull().default(false),
		sort: smallint().notNull().default(0),
		...eventTimestamps()
	},
	(t) => [index().on(t.eventId)]
);

export const eventSessions = pgTable(
	'event_sessions',
	{
		id: eventId(),
		eventId: owner(),
		name: varchar({ length: 200 }).notNull(),
		startsAt: instant().notNull(),
		endsAt: instant().notNull(),
		location: varchar({ length: 200 }),
		capacity: integer(),
		heldCount: integer().notNull().default(0),
		...eventTimestamps()
	},
	(t) => [
		index().on(t.eventId, t.startsAt),
		index()
			.on(t.startsAt, t.id)
			.where(sql`${t.deletedAt} is null`),
		index()
			.on(t.endsAt)
			.where(sql`${t.deletedAt} is null`),
		check('event_sessions_time_order', sql`${t.endsAt} > ${t.startsAt}`)
	]
);

export const ticketTypes = pgTable(
	'ticket_types',
	{
		id: eventId(),
		eventId: owner(),
		name: varchar({ length: 200 }).notNull(),
		price: bigint({ mode: 'number' }).notNull(),
		earlyPrice: bigint({ mode: 'number' }),
		earlyUntil: instant(),
		minAge: smallint(),
		maxAge: smallint(),
		quota: integer(),
		heldCount: integer().notNull().default(0),
		sort: smallint().notNull().default(0),
		...eventTimestamps()
	},
	(t) => [
		index().on(t.eventId),
		check('ticket_types_early_pair', sql`(${t.earlyPrice} is null) = (${t.earlyUntil} is null)`),
		check('ticket_types_nonnegative_prices', sql`${t.price} >= 0 and ${t.earlyPrice} >= 0`)
	]
);
