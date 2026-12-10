import {
	cancelGuestBooking,
	confirmGuestBooking,
	getGuestBooking,
	getGuestWaitlist
} from './guest-service';
import { getWaitlist } from '../waitlist/estimate';
import { branchParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../../http/actor-plugin';
import { clientIp } from '../../../http/client-ip';
import { cancelBooking } from './cancel';
import { createBooking } from './service';
import { getBooking, listEventBookings, listMyBookings } from './staff-list';

export const bookingRoutes = new Elysia({ name: 'bookings' })
	.use(actorPlugin)
	.post(
		'/events/:id/bookings',
		({ actor, params, body, request, server }) =>
			createBooking(actor, params.id, body, clientIp(request, server)),
		{ params: branchParams }
	)
	.resolve(requireActor)
	.get(
		'/bookings/:id',
		({ actor, params, set }) => {
			set.headers['Cache-Control'] = 'no-store';
			return getBooking(actor, params.id);
		},
		{
			params: branchParams
		}
	)
	.get('/bookings/:id/waitlist', ({ actor, params }) => getWaitlist(actor, params.id), {
		params: branchParams
	})
	.get('/me/bookings', ({ actor, query }) => listMyBookings(actor, query))
	.post(
		'/bookings/:id/cancel',
		({ actor, params, body }) => cancelBooking(actor, params.id, body),
		{ params: branchParams }
	);

export const staffBookingRoutes = new Elysia({ name: 'staff-bookings' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get(
		'/events/:id/bookings',
		({ actor, params, query }) => listEventBookings(actor, params.id, query),
		{ params: branchParams }
	);

export const guestBookingRoutes = new Elysia({ name: 'guest-bookings', prefix: '/public/bookings' })
	.get(
		'/:id',
		({ params, headers, set }) => {
			set.headers['Cache-Control'] = 'no-store';
			return getGuestBooking(params.id, headers['x-booking-token']);
		},
		{
			params: branchParams
		}
	)
	.post(
		'/:id/confirm',
		({ params, headers }) => confirmGuestBooking(params.id, headers['x-booking-token']),
		{ params: branchParams }
	)
	.get(
		'/:id/waitlist',
		({ params, headers }) => getGuestWaitlist(params.id, headers['x-booking-token']),
		{ params: branchParams }
	)
	.post(
		'/:id/cancel',
		({ params, headers }) => cancelGuestBooking(params.id, headers['x-booking-token']),
		{ params: branchParams }
	);
