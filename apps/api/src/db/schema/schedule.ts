import { sql } from 'drizzle-orm';
import {
	boolean,
	check,
	date,
	index,
	integer,
	pgEnum,
	pgTable,
	primaryKey,
	smallint,
	text,
	time,
	timestamp,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { branches } from './branch';
import { updatedAt } from './columns';
import { people } from './person';

export const serviceLanguage = pgEnum('service_language', ['id', 'en', 'zh']);
export const serviceStatus = pgEnum('service_status', ['draft', 'published']);

const timestampWithZone = () => timestamp({ withTimezone: true });

export const serviceTemplates = pgTable(
	'service_templates',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		name: varchar({ length: 100 }).notNull(),
		weekday: smallint().notNull(),
		startTime: time().notNull(),
		durationMinutes: smallint().notNull(),
		language: serviceLanguage().notNull(),
		location: varchar({ length: 150 }),
		generatedUntil: date().notNull(),
		createdAt: timestampWithZone().defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestampWithZone()
	},
	(t) => [index().on(t.branchId)]
);

export const services = pgTable(
	'services',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		templateId: uuid().references(() => serviceTemplates.id),
		name: varchar({ length: 100 }).notNull(),
		startsAt: timestampWithZone().notNull(),
		endsAt: timestampWithZone().notNull(),
		language: serviceLanguage().notNull(),
		location: varchar({ length: 150 }),
		worshipLeader: varchar({ length: 150 }),
		speakerPersonId: uuid().references(() => people.id),
		visitingSpeakerName: varchar({ length: 150 }),
		visitingSpeakerChurch: varchar({ length: 150 }),
		sermonTitle: varchar({ length: 200 }),
		biblePassage: varchar({ length: 200 }),
		summary: text(),
		summaryUpdatedAt: timestampWithZone(),
		status: serviceStatus().default('draft').notNull(),
		edited: boolean().default(false).notNull(),
		preCheckIn: boolean().default(false).notNull(),
		preCheckInClosesAt: timestampWithZone(),
		walkInCount: integer().default(0).notNull(),
		expectedWalkInCount: integer().default(0).notNull(),
		createdAt: timestampWithZone().defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestampWithZone()
	},
	(t) => [
		index().on(t.branchId, t.startsAt, t.id),
		index().on(t.speakerPersonId, t.startsAt, t.id),
		index().on(t.templateId),
		index().on(t.endsAt),
		check('services_time_order', sql`${t.endsAt} > ${t.startsAt}`),
		check('services_walk_in_count_nonnegative', sql`${t.walkInCount} >= 0`),
		check('services_expected_walk_in_count_nonnegative', sql`${t.expectedWalkInCount} >= 0`),
		check(
			'services_one_speaker_kind',
			sql`${t.speakerPersonId} is null or ${t.visitingSpeakerName} is null`
		),
		check(
			'services_published_has_speaker',
			sql`${t.status} <> 'published' or ${t.speakerPersonId} is not null or ${t.visitingSpeakerName} is not null`
		)
	]
);

export const serviceBranches = pgTable(
	'service_branches',
	{
		serviceId: uuid()
			.notNull()
			.references(() => services.id),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		deletedAt: timestampWithZone()
	},
	(t) => [primaryKey({ columns: [t.serviceId, t.branchId] }), index().on(t.branchId)]
);
