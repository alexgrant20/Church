import { isNull, sql } from 'drizzle-orm';
import { check, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';

export const branches = pgTable(
	'branches',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		code: varchar({ length: 8 }).notNull(),
		name: varchar({ length: 255 }).notNull(),
		addressLine: varchar({ length: 500 }).notNull(),
		city: varchar({ length: 150 }).notNull(),
		timezone: varchar({ length: 50 }).notNull(),
		deletedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: timestamp({ withTimezone: true, precision: 3 })
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull()
	},
	(t) => [
		check('branches_code_format', sql`${t.code} ~ '^[A-Z]{2,8}$'`),
		uniqueIndex('branches_live_code').on(t.code).where(isNull(t.deletedAt))
	]
);
