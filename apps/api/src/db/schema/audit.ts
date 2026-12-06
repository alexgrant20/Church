import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { branches } from './branch';
import { people } from './person';

export const auditLogs = pgTable(
	'audit_logs',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		actorPersonId: uuid().references(() => people.id),
		action: varchar({ length: 100 }).notNull(),
		entityType: varchar({ length: 50 }).notNull(),
		entityId: uuid().notNull(),
		branchId: uuid().references(() => branches.id),
		diff: jsonb().notNull(),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		index('audit_logs_entity_created_at').on(t.entityType, t.entityId, t.createdAt),
		index('audit_logs_actor_created_at').on(t.actorPersonId, t.createdAt),
		index('audit_logs_branch_id').on(t.branchId)
	]
);
