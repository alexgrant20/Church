import { isNull, sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { updatedAt } from './columns';
import { people } from './person';
import { services } from './schedule';

export const attendanceMethod = pgEnum('attendance_method', [
	'home',
	'check_in_page',
	'door',
	'staff'
]);

export const attendances = pgTable(
	'attendances',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		serviceId: uuid()
			.notNull()
			.references(() => services.id),
		personId: uuid()
			.notNull()
			.references(() => people.id),
		method: attendanceMethod().notNull(),
		checkedInByPersonId: uuid()
			.notNull()
			.references(() => people.id),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestamp({ withTimezone: true })
	},
	(t) => [
		uniqueIndex().on(t.serviceId, t.personId).where(isNull(t.deletedAt)),
		index().on(t.personId, t.createdAt),
		index().on(t.serviceId, t.id),
		index().on(t.checkedInByPersonId)
	]
);

export const preCheckIns = pgTable(
	'pre_check_ins',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		serviceId: uuid()
			.notNull()
			.references(() => services.id),
		personId: uuid()
			.notNull()
			.references(() => people.id),
		byPersonId: uuid()
			.notNull()
			.references(() => people.id),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestamp({ withTimezone: true })
	},
	(t) => [
		uniqueIndex().on(t.serviceId, t.personId).where(isNull(t.deletedAt)),
		index().on(t.personId),
		index().on(t.byPersonId)
	]
);
