import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { bookingAddOns, bookingAnswers, bookingPeople, people } from '../../../db/schema';

export function bookingAttendees(id: string) {
	return db
		.select({
			id: bookingPeople.id,
			personId: bookingPeople.personId,
			name: sql<string | null>`coalesce(${people.fullName}, ${bookingPeople.name})`,
			birthDate: bookingPeople.birthDate,
			ticketTypeId: bookingPeople.ticketTypeId
		})
		.from(bookingPeople)
		.leftJoin(people, eq(people.id, bookingPeople.personId))
		.where(and(eq(bookingPeople.bookingId, id), isNull(bookingPeople.deletedAt)))
		.orderBy(bookingPeople.id);
}

export function bookingAttendeeAddOns(ids: string[]) {
	if (!ids.length) return [];
	return db
		.select({
			attendeeId: bookingAddOns.bookingPersonId,
			addOnId: bookingAddOns.addOnId,
			choice: bookingAddOns.choice
		})
		.from(bookingAddOns)
		.where(and(inArray(bookingAddOns.bookingPersonId, ids), isNull(bookingAddOns.deletedAt)))
		.orderBy(bookingAddOns.id);
}

export function bookingAnswerValues(id: string) {
	return db
		.select({
			attendeeId: bookingAnswers.bookingPersonId,
			questionId: bookingAnswers.questionId,
			value: bookingAnswers.value
		})
		.from(bookingAnswers)
		.where(and(eq(bookingAnswers.bookingId, id), isNull(bookingAnswers.deletedAt)))
		.orderBy(bookingAnswers.id);
}
