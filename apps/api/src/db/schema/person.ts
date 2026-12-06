import { isNull, sql } from 'drizzle-orm';
import {
	date,
	index,
	pgEnum,
	pgTable,
	timestamp,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { branches } from './branch';

export const sex = pgEnum('sex', ['male', 'female']);
export const householdRelation = pgEnum('household_relation', ['head', 'spouse', 'child', 'other']);

export const households = pgTable('households', {
	id: uuid()
		.primaryKey()
		.default(sql`uuidv7()`),
	deletedAt: timestamp({ withTimezone: true }),
	createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
	updatedAt: timestamp({ withTimezone: true, precision: 3 })
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull()
});

export const people = pgTable(
	'people',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		fullName: varchar({ length: 255 }).notNull(),
		nickname: varchar({ length: 100 }),
		sex: sex().notNull(),
		birthDate: date().notNull(),
		phone: varchar({ length: 20 }),
		email: varchar({ length: 255 }),
		addressLine: varchar({ length: 500 }).notNull(),
		city: varchar({ length: 150 }).notNull(),
		homeBranchId: uuid()
			.notNull()
			.references(() => branches.id),
		householdId: uuid()
			.notNull()
			.references(() => households.id),
		householdRelation: householdRelation().notNull(),
		deletedAt: timestamp({ withTimezone: true }),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: timestamp({ withTimezone: true, precision: 3 })
			.defaultNow()
			.$onUpdate(() => new Date())
			.notNull()
	},
	(t) => [
		index('people_branch_name_id').on(t.homeBranchId, t.fullName, t.id).where(isNull(t.deletedAt)),
		index('people_name_id').on(t.fullName, t.id).where(isNull(t.deletedAt)),
		index('people_household_id').on(t.householdId),
		index('people_full_name_trgm')
			.using('gin', t.fullName.op('gin_trgm_ops'))
			.where(isNull(t.deletedAt)),
		index('people_nickname_trgm')
			.using('gin', t.nickname.op('gin_trgm_ops'))
			.where(isNull(t.deletedAt)),
		uniqueIndex('people_one_head_per_household')
			.on(t.householdId)
			.where(sql`${t.householdRelation} = 'head' and ${t.deletedAt} is null`)
	]
);
