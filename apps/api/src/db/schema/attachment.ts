import { isNull, sql } from 'drizzle-orm';
import {
	index,
	integer,
	pgEnum,
	pgTable,
	smallint,
	timestamp,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { updatedAt } from './columns';
import { people } from './person';

export const attachmentOwner = pgEnum('attachment_owner', [
	'person_photo',
	'event_cover',
	'finance_receipt'
]);

export const attachments = pgTable(
	'attachments',
	{
		id: uuid()
			.primaryKey()
			.default(sql`uuidv7()`),
		ownerType: attachmentOwner().notNull(),
		ownerId: uuid().notNull(),
		fileKey: uuid().notNull(),
		thumbKey: uuid().notNull(),
		mime: varchar({ length: 50 }).notNull(),
		bytes: integer().notNull(),
		width: smallint().notNull(),
		height: smallint().notNull(),
		uploadedByPersonId: uuid()
			.notNull()
			.references(() => people.id),
		createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
		updatedAt: updatedAt(),
		deletedAt: timestamp({ withTimezone: true })
	},
	(t) => [
		uniqueIndex('attachments_live_owner').on(t.ownerType, t.ownerId).where(isNull(t.deletedAt)),
		index().on(t.ownerId)
	]
);
