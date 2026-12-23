import type { BookingDetail, BookingView } from '@grii/shared';
import { bookingAnswerValues, bookingAttendeeAddOns, bookingAttendees } from './detail-repository';
import { refundable } from './payment-service';

export async function bookingDetail(
	view: BookingView,
	owner: boolean,
	adjustment: number
): Promise<BookingDetail> {
	const attendees = await bookingAttendees(view.id);
	const canCancel =
		owner && view.paid === 0 && (view.status === 'pending' || view.status === 'waitlisted');
	const replay =
		owner && view.channel === 'online' && ['expired', 'cancelled'].includes(view.status)
			? await replayBooking(view, attendees)
			: null;
	return {
		...view,
		attendees: attendees.map(({ id, name }) => ({ id, name })),
		due: Math.max(0, view.total + adjustment - view.paid),
		refundable: refundable({ ...view, adjustment }, view.paid),
		canCancel,
		replay
	};
}

async function replayBooking(
	view: BookingView,
	attendees: Awaited<ReturnType<typeof bookingAttendees>>
) {
	const [extras, answers] = await Promise.all([
		bookingAttendeeAddOns(attendees.map(({ id }) => id)),
		bookingAnswerValues(view.id)
	]);
	const extrasByPerson = Map.groupBy(extras, ({ attendeeId }) => attendeeId);
	const answersByPerson = Map.groupBy(answers, ({ attendeeId }) => attendeeId);
	return {
		sessionId: view.sessionId,
		people: attendees.map(({ id, personId, name, birthDate, ticketTypeId }) => ({
			personId: personId ?? undefined,
			name: name ?? undefined,
			birthDate: birthDate ?? undefined,
			ticketTypeId,
			addOns: (extrasByPerson.get(id) ?? []).map(({ addOnId, choice }) => ({
				addOnId,
				choice: choice ?? undefined
			})),
			answers: (answersByPerson.get(id) ?? []).map(({ questionId, value }) => ({
				questionId,
				value
			}))
		})),
		answers: (answersByPerson.get(null) ?? []).map(({ questionId, value }) => ({
			questionId,
			value
		}))
	};
}
