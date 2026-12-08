import { sql } from 'drizzle-orm';
import {
	index,
	pgEnum,
	pgTable,
	smallint,
	text,
	timestamp,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';

export const outboxStatus = pgEnum('outbox_status', ['pending', 'sent', 'failed']);

export const emailOutbox = pgTable(
	'email_outbox',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		toEmail: varchar({ length: 255 }).notNull(),
		subject: varchar({ length: 255 }).notNull(),
		body: text().notNull(),
		status: outboxStatus().default('pending').notNull(),
		attempts: smallint().default(0).notNull(),
		nextAttemptAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		lastError: text(),
		sentAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		index('email_outbox_status_next_attempt_at').on(t.status, t.nextAttemptAt),
		index('email_outbox_sent_at').on(t.sentAt)
	]
);
