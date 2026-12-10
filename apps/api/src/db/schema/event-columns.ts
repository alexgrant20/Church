import { sql } from 'drizzle-orm';
import { timestamp, uuid } from 'drizzle-orm/pg-core';
import { updatedAt } from './columns';

export const instant = () => timestamp({ withTimezone: true, precision: 3 });
export const eventId = () =>
	uuid()
		.primaryKey()
		.default(sql`uuidv7()`);
export const eventTimestamps = () => ({
	createdAt: instant().defaultNow().notNull(),
	updatedAt: updatedAt(),
	deletedAt: instant()
});
