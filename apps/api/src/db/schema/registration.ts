import type { StoredRegistrationPayload } from '@grii/shared';
import { isNull, sql } from 'drizzle-orm';
import {
	char,
	check,
	index,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	smallint,
	text,
	timestamp,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { locale } from './auth';
import { branches } from './branch';
import { updatedAt } from './columns';
import { households, people } from './person';

export const registrationKind = pgEnum('registration_kind', ['household', 'addition']);
export const decisionStatus = pgEnum('decision_status', ['pending', 'approved', 'declined']);
export const emailCodePurpose = pgEnum('email_code_purpose', [
	'registration',
	'login_request',
	'email_change'
]);
export const ipAction = pgEnum('ip_action', ['code', 'submit', 'booking', 'login']);

export const registrationLinks = pgTable(
	'registration_links',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		// Printed on posters, so not a secret; stored plain so the QR code can be shown again.
		token: varchar({ length: 64 }).notNull().unique('registration_links_token'),
		createdByPersonId: uuid()
			.notNull()
			.references(() => people.id),
		revokedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [uniqueIndex('registration_links_live_branch').on(t.branchId).where(isNull(t.revokedAt))]
);

export const registrations = pgTable(
	'registrations',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		kind: registrationKind().notNull(),
		targetHouseholdId: uuid().references(() => households.id),
		status: decisionStatus().default('pending').notNull(),
		payload: jsonb().$type<StoredRegistrationPayload>().notNull(),
		contactEmail: varchar({ length: 255 }).notNull(),
		locale: locale().default('id').notNull(),
		submittedByPersonId: uuid().references(() => people.id),
		declineReason: text(),
		decidedByPersonId: uuid().references(() => people.id),
		decidedAt: timestamp({ withTimezone: true }),
		householdId: uuid().references(() => households.id),
		deletedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('registrations_queue').on(t.branchId, t.status, t.id),
		check(
			'registrations_target_for_addition',
			sql`(${t.targetHouseholdId} is not null) = (${t.kind} = 'addition')`
		)
	]
);

export const emailCodes = pgTable(
	'email_codes',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		purpose: emailCodePurpose().notNull(),
		email: varchar({ length: 255 }).notNull(),
		emailHash: char({ length: 64 }).notNull(),
		personId: uuid().references(() => people.id, { onDelete: 'cascade' }),
		codeHash: char({ length: 64 }).notNull(),
		challengeHash: char({ length: 64 }).notNull().unique('email_codes_challenge_hash_unique'),
		attempts: smallint().default(0).notNull(),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		verifiedAt: timestamp({ withTimezone: true }),
		consumedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		index('email_codes_email_purpose_created_at').on(t.emailHash, t.purpose, t.createdAt),
		index('email_codes_created_at').on(t.createdAt)
	]
);

export const ipThrottles = pgTable(
	'ip_throttles',
	{
		ipHash: char({ length: 64 }).notNull(),
		action: ipAction().notNull(),
		count: smallint().notNull(),
		windowStartedAt: timestamp({ withTimezone: true }).notNull()
	},
	(t) => [
		primaryKey({ columns: [t.ipHash, t.action] }),
		index('ip_throttles_window_started_at').on(t.windowStartedAt)
	]
);
