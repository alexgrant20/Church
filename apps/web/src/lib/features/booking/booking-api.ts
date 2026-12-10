import type { BookingInput } from '@grii/shared';
import { api, call } from '$lib/api/api';

type BookingPeriod = 'upcoming' | 'past';
const auth = (token: string) => ({ headers: { 'X-Booking-Token': token } });

export const createBooking = (id: string, input: BookingInput) =>
	call(api.events({ id }).bookings.post(input), true);

export const getBooking = (id: string, token?: string) =>
	token
		? call(api.public.bookings({ id }).get(auth(token)), true)
		: call(api.bookings({ id }).get(), true);

export const startPayment = (id: string, token?: string) =>
	token
		? call(api.public.bookings({ id }).pay.post(undefined, auth(token)), true)
		: call(api.bookings({ id }).pay.post(), true);

export const cancelBooking = (id: string, token?: string) =>
	token
		? call(api.public.bookings({ id }).cancel.post(undefined, auth(token)), true)
		: call(api.bookings({ id }).cancel.post({}), true);

export const listMyBookings = (when: BookingPeriod, cursor: string | null) =>
	call(api.me.bookings.get({ query: { when, cursor: cursor ?? undefined } }));

export const getWaitlist = (id: string, token?: string) =>
	token
		? call(api.public.bookings({ id }).waitlist.get(auth(token)), true)
		: call(api.bookings({ id }).waitlist.get(), true);

export const confirmBooking = (id: string, token: string) =>
	call(api.public.bookings({ id }).confirm.post(undefined, auth(token)), true);
