import { isNull, sql } from 'drizzle-orm';
import {
	boolean,
	index,
	jsonb,
	pgEnum,
	pgTable,
	timestamp,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { branches } from './branch';
import { bytea, updatedAt } from './columns';

export const settings = pgTable(
	'settings',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		key: varchar({ length: 100 }).notNull(),
		branchId: uuid().references(() => branches.id),
		value: jsonb().notNull(),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestamp({ withTimezone: true })
	},
	(t) => [
		// The migration adds NULLS NOT DISTINCT to enforce one live church-wide value.
		uniqueIndex('settings_live_key_branch').on(t.key, t.branchId).where(isNull(t.deletedAt)),
		index('settings_branch_id').on(t.branchId)
	]
);

export const paymentProvider = pgEnum('payment_provider', ['midtrans']);

export const paymentAccounts = pgTable(
	'payment_accounts',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		branchId: uuid().references(() => branches.id),
		provider: paymentProvider().default('midtrans').notNull(),
		isProduction: boolean().notNull(),
		clientKey: varchar({ length: 200 }).notNull(),
		serverKeyCipher: bytea().notNull(),
		serverKeyLast4: varchar({ length: 4 }).notNull(),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestamp({ withTimezone: true })
	},
	(t) => [
		// The migration adds NULLS NOT DISTINCT for the church-wide account.
		uniqueIndex('payment_accounts_live_branch_provider')
			.on(t.branchId, t.provider)
			.where(isNull(t.deletedAt)),
		index('payment_accounts_branch_id').on(t.branchId)
	]
);
