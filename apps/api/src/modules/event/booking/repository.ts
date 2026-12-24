import { alias } from 'drizzle-orm/pg-core';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import {
	accounts,
	bookingPeople,
	bookings,
	branches,
	events,
	households,
	payments,
	people
} from '../../../db/schema';
import { NotFoundError } from '../../../errors';
import type { priceBooking } from '@grii/shared';
import { branchScope, lockEvent, type EventScope } from '../setup/repository';

export type BookingRow = typeof bookings.$inferSelect;
export type Pricing = ReturnType<typeof priceBooking>;

export async function lockEventAndBooking(tx: Tx, bookingId: string, scope: EventScope = 'all') {
	const [ref] = await tx
		.select({ eventId: bookings.eventId })
		.from(bookings)
		.where(and(eq(bookings.id, bookingId), isNull(bookings.deletedAt)));
	if (!ref) throw new NotFoundError();
	const event = await lockEvent(tx, ref.eventId, scope);
	if (!event) throw new NotFoundError();
	const [booking] = await tx
		.select()
		.from(bookings)
		.where(
			and(eq(bookings.id, bookingId), eq(bookings.eventId, event.id), isNull(bookings.deletedAt))
		)
		.for('update');
	if (!booking) throw new NotFoundError();
	return { event, booking };
}

export async function bookingBranch(eventId: string, scope: EventScope = 'all') {
	const [row] = await db
		.select({ branchId: branches.id, timeZone: branches.timezone })
		.from(events)
		.innerJoin(branches, eq(events.branchId, branches.id))
		.where(
			and(
				eq(events.id, eventId),
				branchScope(scope),
				isNull(events.deletedAt),
				isNull(branches.deletedAt)
			)
		);
	if (!row) throw new NotFoundError();
	return row;
}

const booker = alias(people, 'booker');

export function bookingHousehold(eventId: string, personId: string, selectedIds: string[]) {
	return db
		.select({
			id: people.id,
			fullName: people.fullName,
			birthDate: people.birthDate,
			email: booker.email,
			locale: accounts.locale,
			alreadyBooked: sql<boolean>`${bookingPeople.id} is not null`
		})
		.from(booker)
		.innerJoin(households, and(eq(households.id, booker.householdId), isNull(households.deletedAt)))
		.innerJoin(
			people,
			and(
				eq(people.householdId, booker.householdId),
				isNull(people.deletedAt),
				inArray(people.id, [...new Set([personId, ...selectedIds])])
			)
		)
		.leftJoin(accounts, eq(accounts.personId, booker.id))
		.leftJoin(
			bookingPeople,
			and(
				eq(bookingPeople.eventId, eventId),
				eq(bookingPeople.personId, people.id),
				eq(bookingPeople.uniquePerson, true),
				isNull(bookingPeople.deletedAt)
			)
		)
		.where(and(eq(booker.id, personId), isNull(booker.deletedAt)));
}

export async function saveBooking(tx: Tx, booking: BookingRow, fields: Partial<BookingRow>) {
	const [row] = await tx
		.update(bookings)
		.set(fields)
		.where(
			and(
				eq(bookings.id, booking.id),
				eq(bookings.eventId, booking.eventId),
				isNull(bookings.deletedAt)
			)
		)
		.returning();
	return row;
}

export function setUniquePeople(tx: Tx, booking: BookingRow, uniquePerson: boolean) {
	return tx
		.update(bookingPeople)
		.set({ uniquePerson })
		.where(
			and(
				eq(bookingPeople.bookingId, booking.id),
				eq(bookingPeople.eventId, booking.eventId),
				isNull(bookingPeople.deletedAt),
				eq(bookingPeople.uniquePerson, !uniquePerson)
			)
		);
}

export async function paidAmount(tx: Tx, bookingId: string) {
	const [row] = await tx
		.select({ paid: sql<number>`coalesce(sum(${payments.amount}), 0)`.mapWith(Number) })
		.from(payments)
		.where(
			and(
				eq(payments.bookingId, bookingId),
				eq(payments.status, 'paid'),
				isNull(payments.deletedAt)
			)
		);
	return row.paid;
}

export async function readBooking(tx: Tx, booking: Pick<BookingRow, 'id' | 'eventId'>) {
	const [row] = await tx
		.select()
		.from(bookings)
		.where(
			and(
				eq(bookings.id, booking.id),
				eq(bookings.eventId, booking.eventId),
				isNull(bookings.deletedAt)
			)
		);
	return row;
}
