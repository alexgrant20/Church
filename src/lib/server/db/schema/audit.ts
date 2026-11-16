import { pgTable, uuid, varchar, timestamp, jsonb, index } from 'drizzle-orm/pg-core';
import { id } from './columns';
import { people } from './people';
import { branches } from './branch';

export const auditLogs = pgTable(
	'audit_logs',
	{
		id: id(),
		actorPersonId: uuid().references(() => people.id, { onDelete: 'set null' }),
		onBehalfOfPersonId: uuid().references(() => people.id, { onDelete: 'set null' }),
		action: varchar({ length: 100 }).notNull(),
		entityType: varchar({ length: 100 }).notNull(),
		entityId: uuid().notNull(),
		branchId: uuid().references(() => branches.id, { onDelete: 'set null' }),
		diff: jsonb(),
		metadata: jsonb(),
		createdAt: timestamp({ withTimezone: true }).notNull().defaultNow()
	},
	(table) => [
		index('audit_logs_entity_idx').on(table.entityType, table.entityId),
		index('audit_logs_branch_created_idx').on(table.branchId, table.createdAt),
		index('audit_logs_actor_created_idx').on(table.actorPersonId, table.createdAt)
	]
);
