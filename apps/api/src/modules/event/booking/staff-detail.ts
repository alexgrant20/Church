import { z } from 'zod';
import { eventUuid } from '@grii/shared';
import { NotFoundError } from '../../../errors';
import { listHistory } from '../../audit/service';
import type { Actor } from '../../scope/actor';
import { getReadableBranchIds } from '../../scope/scope';
import {
	bookingAnswerValues,
	bookingAttendeeAddOns,
	bookingAttendees,
	bookingPayments
} from './detail-repository';
import { bookingStats, findStaffBookingRow } from './list-repository';
import { refundable } from './payment-service';
import { bookingView } from './staff-list';

async function staffRow(actor: Actor, eventId: string, bookingId: string) {
	const [row] = await findStaffBookingRow(eventId, bookingId, getReadableBranchIds(actor));
	if (!row) throw new NotFoundError();
	return row;
}

export async function getStaffBooking(actor: Actor, eventId: string, bookingId: string) {
	const row = await staffRow(actor, eventId, bookingId);
	const [stats, attendees, answers, payments] = await Promise.all([
		bookingStats([bookingId]),
		bookingAttendees(bookingId),
		bookingAnswerValues(bookingId),
		bookingPayments(bookingId)
	]);
	const addOns = Map.groupBy(
		await bookingAttendeeAddOns(attendees.map(({ id }) => id)),
		({ attendeeId }) => attendeeId
	);
	const view = bookingView(row, stats);
	const adjustedTotal = view.total + row.adjustment;
	return {
		...view,
		adjustedTotal,
		due: Math.max(0, adjustedTotal - view.paid),
		refundable: refundable(row, view.paid),
		adjustment: row.adjustment,
		cancelReason: row.cancelReason,
		attendees: attendees.map(({ id, name, ticket, price }) => ({
			id,
			name,
			ticket,
			price,
			addOns: addOns.get(id) ?? []
		})),
		answers,
		payments
	};
}

const historyQuery = z.object({ cursor: eventUuid.optional() });

export async function getBookingAdjustments(
	actor: Actor,
	eventId: string,
	bookingId: string,
	query: unknown
) {
	const { cursor } = historyQuery.parse(query);
	await staffRow(actor, eventId, bookingId);
	return listHistory(actor, 'booking', bookingId, cursor ?? null, 50, 'booking.adjusted');
}
