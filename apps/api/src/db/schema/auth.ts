import { locales } from '@grii/shared';
import { sql } from 'drizzle-orm';
import {
	char,
	index,
	pgEnum,
	pgTable,
	smallint,
	timestamp,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { updatedAt } from './columns';
import { people } from './person';

export const accountStatus = pgEnum('account_status', ['active', 'suspended']);
export const locale = pgEnum('locale', locales);
export const otpPurpose = pgEnum('otp_purpose', ['login', 'password']);

export const accounts = pgTable('accounts', {
	personId: uuid()
		.primaryKey()
		.references(() => people.id),
	passwordHash: varchar(),
	passwordSetAt: timestamp({ withTimezone: true }),
	lastLoginAt: timestamp({ withTimezone: true }),
	status: accountStatus().default('active').notNull(),
	locale: locale(),
	createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
	updatedAt: updatedAt()
});

export const sessions = pgTable(
	'sessions',
	{
		id: char({ length: 64 }).primaryKey(),
		personId: uuid()
			.notNull()
			.references(() => people.id, { onDelete: 'cascade' }),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [index('sessions_person_id').on(t.personId), index('sessions_expires_at').on(t.expiresAt)]
);

export const otpCodes = pgTable(
	'otp_codes',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		personId: uuid()
			.notNull()
			.references(() => people.id, { onDelete: 'cascade' }),
		purpose: otpPurpose().notNull(),
		codeHash: char({ length: 64 }).notNull(),
		challengeHash: char({ length: 64 }).notNull().unique('otp_codes_challenge_hash_unique'),
		attempts: smallint().default(0).notNull(),
		expiresAt: timestamp({ withTimezone: true }).notNull(),
		consumedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		index('otp_codes_person_purpose_created_at').on(t.personId, t.purpose, t.createdAt),
		index('otp_codes_created_at').on(t.createdAt)
	]
);

export const loginThrottles = pgTable(
	'login_throttles',
	{
		identifierHash: char({ length: 64 }).primaryKey(),
		failedCount: smallint().default(0).notNull(),
		lockedUntil: timestamp({ withTimezone: true }),
		// The throttle upsert exposes updated_at on both the stored and proposed rows.
		updatedAt: updatedAt(sql`login_throttles.updated_at`)
	},
	(t) => [index('login_throttles_updated_at').on(t.updatedAt)]
);
