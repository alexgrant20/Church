import { branchParams, refundInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff, requireUsher } from '../../http/actor-plugin';
import { adjustBooking, markRefunded } from './adjust-service';
import { startOnlinePayment } from './pay-service';
import { handleNotification } from './midtrans/notify';
import { counterBooking, myTakings, recordPayment } from './counter-service';

export const paymentRoutes = new Elysia({ name: 'payments' })
	.post('/payments/midtrans/notify', async ({ body }) => {
		await handleNotification(body);
		return { ok: true };
	})
	.post(
		'/public/bookings/:id/pay',
		({ params, headers }) => startOnlinePayment(params.id, { token: headers['x-booking-token'] }),
		{ params: branchParams }
	)
	.use(actorPlugin)
	.resolve(requireActor)
	.post('/bookings/:id/pay', ({ actor, params }) => startOnlinePayment(params.id, { actor }), {
		params: branchParams
	})
	.resolve(requireStaff)
	.post(
		'/bookings/:id/adjust',
		({ actor, params, body }) => adjustBooking(actor, params.id, body),
		{
			params: branchParams
		}
	)
	.post(
		'/bookings/:id/refunded',
		({ actor, params, body }) => markRefunded(actor, params.id, body.note),
		{
			params: branchParams,
			body: refundInput
		}
	)
	.post(
		'/bookings/:id/payments',
		({ actor, params, body }) => recordPayment(actor, params.id, body),
		{
			params: branchParams
		}
	);

export const counterRoutes = new Elysia({ name: 'counter-payments' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireUsher)
	.post(
		'/events/:id/counter-bookings',
		({ actor, params, body }) => counterBooking(actor, params.id, body),
		{
			params: branchParams
		}
	)
	.get('/me/takings', ({ actor, query }) => myTakings(actor, query.date));
