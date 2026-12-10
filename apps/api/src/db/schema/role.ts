import { isNull, sql } from 'drizzle-orm';
import { check, index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { branches } from './branch';
import { people } from './person';

export const staffRole = pgEnum('staff_role', ['superadmin', 'branch_admin', 'pastor', 'usher']);

export const roleAssignments = pgTable(
	'role_assignments',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		personId: uuid()
			.notNull()
			.references(() => people.id),
		role: staffRole().notNull(),
		branchId: uuid().references(() => branches.id),
		deletedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull()
	},
	(t) => [
		check(
			'role_assignments_branch_scope',
			sql`(${t.role} = 'superadmin') = (${t.branchId} is null)`
		),
		// The migration adds NULLS NOT DISTINCT because Drizzle only supports it on full constraints.
		uniqueIndex('role_assignments_live_person_role_branch')
			.on(t.personId, t.role, t.branchId)
			.where(isNull(t.deletedAt)),
		uniqueIndex('role_assignments_one_pastor')
			.on(t.personId)
			.where(sql`${t.role} = 'pastor' and ${t.deletedAt} is null`),
		index('role_assignments_person_id').on(t.personId),
		index('role_assignments_branch_id').on(t.branchId)
	]
);
