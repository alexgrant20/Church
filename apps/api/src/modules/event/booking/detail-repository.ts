import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import {
	bookingAddOns,
	bookingAnswers,
	bookingPeople,
	eventAddOns,
	eventQuestions,
	payments,
	people,
	ticketTypes
} from '../../../db/schema';

export function bookingAttendees(id: string) {
	return db
		.select({
			id: bookingPeople.id,
			personId: bookingPeople.personId,
			name: sql<string | null>`coalesce(${people.fullName}, ${bookingPeople.name})`,
			birthDate: bookingPeople.birthDate,
			ticketTypeId: bookingPeople.ticketTypeId,
			ticket: ticketTypes.name,
			price: bookingPeople.price
		})
		.from(bookingPeople)
		.innerJoin(ticketTypes, eq(ticketTypes.id, bookingPeople.ticketTypeId))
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
			choice: bookingAddOns.choice,
			name: eventAddOns.name,
			price: bookingAddOns.price
		})
		.from(bookingAddOns)
		.innerJoin(eventAddOns, eq(eventAddOns.id, bookingAddOns.addOnId))
		.where(and(inArray(bookingAddOns.bookingPersonId, ids), isNull(bookingAddOns.deletedAt)))
		.orderBy(bookingAddOns.id);
}

export function bookingPayments(id: string) {
	return db
		.select({
			id: payments.id,
			method: payments.method,
			status: payments.status,
			amount: payments.amount,
			note: payments.note,
			paidAt: payments.paidAt
		})
		.from(payments)
		.where(and(eq(payments.bookingId, id), isNull(payments.deletedAt)))
		.orderBy(payments.id);
}

export function bookingAnswerValues(id: string) {
	return db
		.select({
			attendeeId: bookingAnswers.bookingPersonId,
			questionId: bookingAnswers.questionId,
			value: bookingAnswers.value,
			kind: eventQuestions.kind,
			label: eventQuestions.label
		})
		.from(bookingAnswers)
		.innerJoin(eventQuestions, eq(eventQuestions.id, bookingAnswers.questionId))
		.where(and(eq(bookingAnswers.bookingId, id), isNull(bookingAnswers.deletedAt)))
		.orderBy(bookingAnswers.id);
}
