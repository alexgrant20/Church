import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { locale } from './auth';
import { branches } from './branch';
import { updatedAt } from './columns';
import { people } from './person';
import { decisionStatus } from './registration';

export const loginRequests = pgTable(
	'login_requests',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		personId: uuid()
			.notNull()
			.references(() => people.id),
		branchId: uuid()
			.notNull()
			.references(() => branches.id),
		email: varchar({ length: 255 }).notNull(),
		locale: locale().default('id').notNull(),
		status: decisionStatus().default('pending').notNull(),
		declineReason: text(),
		decidedByPersonId: uuid().references(() => people.id),
		decidedAt: timestamp({ withTimezone: true }),
		deletedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('login_requests_queue').on(t.branchId, t.status, t.id),
		uniqueIndex('login_requests_one_pending')
			.on(t.personId)
			.where(sql`${t.status} = 'pending' and ${t.deletedAt} is null`)
	]
);
