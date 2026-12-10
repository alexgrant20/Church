import { sql } from 'drizzle-orm';
import {
	bigint,
	index,
	pgEnum,
	pgTable,
	text,
	uniqueIndex,
	uuid,
	varchar
} from 'drizzle-orm/pg-core';
import { bookings } from './booking';
import { eventId, eventTimestamps, instant } from './event-columns';
import { people } from './person';
import { paymentAccounts } from './setting';

export const bookingPaymentProvider = pgEnum('booking_payment_provider', ['counter', 'midtrans']);
export const paymentStatus = pgEnum('payment_status', ['pending', 'paid', 'failed']);

export const payments = pgTable(
	'payments',
	{
		id: eventId(),
		bookingId: uuid()
			.notNull()
			.references(() => bookings.id),
		paymentAccountId: uuid().references(() => paymentAccounts.id),
		provider: bookingPaymentProvider().notNull(),
		method: varchar({ length: 30 }).notNull(),
		amount: bigint({ mode: 'number' }).notNull(),
		status: paymentStatus().notNull(),
		providerRef: text(),
		snapToken: text(),
		redirectUrl: text(),
		note: text(),
		recordedByPersonId: uuid().references(() => people.id),
		paidAt: instant(),
		...eventTimestamps()
	},
	(t) => [
		index().on(t.bookingId),
		index().on(t.recordedByPersonId, t.paidAt),
		uniqueIndex('payments_open_midtrans')
			.on(t.bookingId)
			.where(
				sql`${t.provider} = 'midtrans' and ${t.status} = 'pending' and ${t.deletedAt} is null`
			),
		uniqueIndex()
			.on(t.providerRef)
			.where(sql`${t.providerRef} is not null and ${t.deletedAt} is null`)
	]
);
