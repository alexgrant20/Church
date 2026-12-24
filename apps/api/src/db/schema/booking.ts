import { sql } from 'drizzle-orm';
import {
	bigint,
	boolean,
	char,
	check,
	date,
	index,
	pgEnum,
	pgTable,
	text,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import { locale } from './auth';
import { bytea } from './columns';
import { eventId, eventTimestamps, instant } from './event-columns';
import { events } from './event';
import { eventAddOns, eventQuestions, eventSessions, ticketTypes } from './event-parts';
import { people } from './person';

export const bookingStatus = pgEnum('booking_status', [
	'pending',
	'confirmed',
	'waitlisted',
	'cancelled',
	'expired'
]);
export const bookingChannel = pgEnum('booking_channel', ['online', 'counter']);

const event = () =>
	uuid()
		.notNull()
		.references(() => events.id);
const person = () => uuid().references(() => people.id);
const money = () => bigint({ mode: 'number' }).notNull();

export const bookings = pgTable(
	'bookings',
	{
		id: eventId(),
		eventId: event(),
		sessionId: uuid()
			.notNull()
			.references(() => eventSessions.id),
		bookerPersonId: person(),
		guestName: text(),
		guestEmail: text(),
		guestPhone: text(),
		guestAddress: text(),
		guestIpHash: bytea(),
		consentAt: instant(),
		channel: bookingChannel().notNull(),
		locale: locale().default('id').notNull(),
		createdByPersonId: person(),
		status: bookingStatus().notNull(),
		holdUntil: instant(),
		total: money(),
		adjustment: money().default(0),
		adjustmentReason: text(),
		refundDue: boolean().notNull().default(false),
		ticketCode: char({ length: 8 }).notNull(),
		accessTokenHash: bytea(),
		previousAccessTokenHash: bytea(),
		cancelReason: text(),
		...eventTimestamps()
	},
	(t) => [
		uniqueIndex('bookings_ticket_code_live')
			.on(t.ticketCode)
			.where(sql`${t.deletedAt} is null`),
		index().on(t.sessionId, t.status, t.createdAt, t.id),
		index().on(t.eventId, t.status, t.createdAt, t.id),
		index().on(t.eventId, t.createdAt, t.id),
		index().on(t.bookerPersonId, t.createdAt, t.id),
		index().on(t.eventId, t.guestIpHash),
		index().on(t.status, t.holdUntil),
		check(
			'bookings_online_contact',
			sql`${t.channel} = 'counter' or ${t.bookerPersonId} is not null or ${t.guestEmail} is not null`
		),
		check(
			'bookings_ticket_code_alphabet',
			sql`${t.ticketCode} ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$'`
		)
	]
);

const booking = () =>
	uuid()
		.notNull()
		.references(() => bookings.id);

export const bookingPeople = pgTable(
	'booking_people',
	{
		id: eventId(),
		bookingId: booking(),
		eventId: event(),
		personId: person(),
		name: text(),
		birthDate: date(),
		ticketTypeId: uuid()
			.notNull()
			.references(() => ticketTypes.id),
		price: money(),
		uniquePerson: boolean().notNull().default(false),
		checkedInAt: instant(),
		checkedInByPersonId: person(),
		...eventTimestamps()
	},
	(t) => [
		index().on(t.bookingId),
		index().on(t.ticketTypeId),
		uniqueIndex('booking_people_one_per_event')
			.on(t.eventId, t.personId)
			.where(sql`${t.uniquePerson} and ${t.personId} is not null and ${t.deletedAt} is null`)
	]
);

export const bookingAddOns = pgTable(
	'booking_add_ons',
	{
		id: eventId(),
		bookingPersonId: uuid()
			.notNull()
			.references(() => bookingPeople.id),
		addOnId: uuid()
			.notNull()
			.references(() => eventAddOns.id),
		choice: text(),
		price: money(),
		...eventTimestamps()
	},
	(t) => [index().on(t.bookingPersonId), index().on(t.addOnId)]
);

export const bookingAnswers = pgTable(
	'booking_answers',
	{
		id: eventId(),
		bookingId: booking(),
		bookingPersonId: uuid().references(() => bookingPeople.id),
		questionId: uuid()
			.notNull()
			.references(() => eventQuestions.id),
		value: text().notNull(),
		...eventTimestamps()
	},
	(t) => [index().on(t.bookingId)]
);
