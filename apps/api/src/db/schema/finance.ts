import { isNull, sql } from 'drizzle-orm';
import {
	bigint,
	char,
	check,
	date,
	index,
	pgEnum,
	pgTable,
	text,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { financeCategoryKinds, financeEntryKinds, financePlaces } from '@grii/shared';
import { branches } from './branch';
import { eventId, eventTimestamps, instant } from './event-columns';
import { updatedAt } from './columns';
import { people } from './person';

export const financeCategoryKind = pgEnum('finance_category_kind', financeCategoryKinds);
export const financeEntryKind = pgEnum('finance_entry_kind', financeEntryKinds);
export const financePlace = pgEnum('finance_place', financePlaces);

const money = () => bigint({ mode: 'number' }).notNull();

export const cashbooks = pgTable(
	'cashbooks',
	{
		branchId: uuid()
			.primaryKey()
			.references(() => branches.id),
		currency: char({ length: 3 }).notNull(),
		firstMonth: char({ length: 7 }).notNull(),
		openingCash: money(),
		openingBank: money(),
		closedThrough: char({ length: 7 }),
		createdAt: instant().defaultNow().notNull(),
		updatedAt: updatedAt()
	},
	(t) => [
		check('cashbooks_first_month', sql`${t.firstMonth} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`),
		check('cashbooks_closed_through', sql`${t.closedThrough} >= ${t.firstMonth}`)
	]
);

export const financeCategories = pgTable(
	'finance_categories',
	{
		id: eventId(),
		kind: financeCategoryKind().notNull(),
		name: varchar({ length: 80 }).notNull(),
		archivedAt: instant(),
		createdAt: instant().defaultNow().notNull(),
		updatedAt: updatedAt()
	},
	(t) => [
		uniqueIndex('finance_categories_live_name')
			.on(t.kind, sql`lower(${t.name})`)
			.where(isNull(t.archivedAt))
	]
);

export const financeEntries = pgTable(
	'finance_entries',
	{
		id: eventId(),
		branchId: uuid()
			.notNull()
			.references(() => cashbooks.branchId),
		kind: financeEntryKind().notNull(),
		date: date().notNull(),
		amount: money(),
		place: financePlace().notNull(),
		toPlace: financePlace(),
		categoryId: uuid().references(() => financeCategories.id),
		note: text(),
		recordedByPersonId: uuid()
			.notNull()
			.references(() => people.id),
		...eventTimestamps()
	},
	(t) => [
		index().on(t.branchId, t.date, t.id),
		index().on(t.categoryId),
		uniqueIndex('finance_entries_one_offering')
			.on(t.branchId, t.date, t.categoryId, t.place)
			.where(sql`${t.kind} = 'offering' and ${t.deletedAt} is null`),
		check('finance_entries_amount', sql`${t.amount} > 0`),
		check(
			'finance_entries_shape',
			sql`case when ${t.kind} = 'transfer'
				then ${t.toPlace} is not null and ${t.toPlace} <> ${t.place} and ${t.categoryId} is null
				else ${t.toPlace} is null and ${t.categoryId} is not null end`
		)
	]
);
