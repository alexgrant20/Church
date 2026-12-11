import type { BookingStatus } from '@grii/shared';
import { api, call } from '$lib/api/api';
import { m } from '$lib/paraglide/messages.js';
import { eventApi } from './setup-api';

export type Filter = 'all' | BookingStatus | 'refundDue';

export function loadBookings(id: string, cursor: string | null, filter: Filter, q: string) {
	return call(
		eventApi(id).bookings.get({
			query: {
				cursor: cursor ?? undefined,
				status: filter === 'all' || filter === 'refundDue' ? undefined : filter,
				refundDue: filter === 'refundDue' ? 'true' : undefined,
				q: q || undefined
			}
		})
	);
}

export const bookingLabels = {
	all: m.staff_booking_all,
	pending: m.status_pending,
	confirmed: m.booking_confirmed,
	waitlisted: m.booking_waitlisted,
	cancelled: m.booking_cancelled,
	expired: m.staff_booking_expired,
	refundDue: m.staff_booking_refund
};

export const bookingTones = {
	pending: 'warning',
	confirmed: 'positive',
	waitlisted: 'neutral',
	cancelled: 'neutral',
	expired: 'neutral'
} as const;

export function bookingEndpoint(eventId: string, bookingId: string) {
	return eventApi(eventId).bookings({ bookingId });
}

export function loadStaffBooking(eventId: string, id: string) {
	return call(bookingEndpoint(eventId, id).get());
}

export function bookingAction(id: string) {
	return api.bookings({ id });
}

export type StaffBookingDetail = Awaited<ReturnType<typeof loadStaffBooking>>;
export type BookingCounts = Awaited<ReturnType<typeof loadBookings>>['counts'];
