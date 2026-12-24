import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../db/client';
import { resetDb } from '../../db/test-setup';
import { held } from '../event/booking/test-fixtures';
import { createBooking } from '../event/booking/service';
import { cancelBooking } from '../event/booking/cancel';
import { runHoldsAndOffers } from '../event/waitlist/job';
import { recordPayment } from './counter-service';
import {
	actions,
	notice,
	notify,
	openOrder,
	paymentState,
	settle
} from './midtrans/notify-fixtures';
import { moveHold, pendingBooking } from './test-fixtures';
import { callerAt } from '../person/test-fixtures';

beforeEach(resetDb);

test('late settlement clears the refund flag when it covers the rest after a counter payment', async () => {
	const f = await pendingBooking();
	await recordPayment(f.admin.actor, f.id, { method: 'cash', amount: 100000 });
	const order = await openOrder(f.id, { actor: f.actor });
	expect(order.amount).toBe(1800000);
	await moveHold(f.id, -1);
	await runHoldsAndOffers(new Date());
	expect((await paymentState(f.id, order.id)).booking).toMatchObject({
		status: 'expired',
		refundDue: true
	});
	await settle(order);
	expect((await paymentState(f.id, order.id)).booking).toMatchObject({
		status: 'confirmed',
		refundDue: false
	});
	expect(await actions('booking.refund_due_cleared')).toMatchObject([
		{ entityId: f.id, actorPersonId: null, diff: { refundDue: { before: true, after: false } } }
	]);
});

test('the system is the audit actor when settlement retakes an expired place', async () => {
	const f = await pendingBooking();
	const order = await openOrder(f.id, { actor: f.actor });
	await moveHold(f.id, -1);
	await runHoldsAndOffers(new Date());
	await settle(order);
	expect(await actions('booking.pending')).toContainEqual(
		expect.objectContaining({
			entityId: f.id,
			actorPersonId: null,
			diff: { status: { before: 'expired', after: 'pending' } }
		})
	);
});

test('settlement racing the minute job preserves counts in all 20 rounds', async () => {
	const first = await pendingBooking({ capacity: 1 });
	for (let i = 0; i < 20; i++) {
		const f =
			i === 0 ? first : await pendingBooking({ admin: first.admin, account: false, capacity: 1 });
		const order = await openOrder(f.id, { actor: f.actor });
		const [{ response }] = await Promise.all([
			notify(notice(order)),
			runHoldsAndOffers(new Date(Date.now() + 11 * 60000))
		]);
		expect(response.status).toBe(200);
		const { booking, payment } = await paymentState(f.id, order.id);
		expect(payment.status).toBe('paid');
		if (booking.status !== 'confirmed')
			expect(booking).toMatchObject({ status: 'expired', refundDue: true });
		const [live] = await db.$client`
			select count(*)::int as n from booking_people p join bookings b on b.id = p.booking_id
			where b.event_id = ${f.event.id} and b.status in ('pending', 'confirmed')
				and p.deleted_at is null and b.deleted_at is null`;
		expect(live.n).toBe(booking.status === 'confirmed' ? 1 : 0);
		expect(await held(f.event.id)).toMatchObject({
			event: live.n,
			session: live.n,
			ticket: live.n
		});
	}
}, 30000);

test.each(['free', 'taken', 'rebooked', 'cancelled'] as const)(
	'late settlement when places are %s',
	async (scenario) => {
		const f = await pendingBooking({ capacity: scenario === 'rebooked' ? 2 : 1 });
		const order = await openOrder(f.id, { actor: f.actor });
		if (scenario === 'cancelled') {
			await cancelBooking(f.actor, f.id, {});
		} else {
			await moveHold(f.id, -1);
			await runHoldsAndOffers(new Date());
			expect(await held(f.event.id)).toMatchObject({ event: 0, session: 0, ticket: 0 });
		}
		if (scenario === 'taken' || scenario === 'rebooked') {
			const replacement = scenario === 'rebooked' ? f : await f.member();
			const booking = await createBooking(
				replacement.actor,
				f.event.id,
				replacement.input,
				callerAt('replacement')
			);
			const next = await openOrder(booking.bookingId, { actor: replacement.actor });
			await settle(next);
			expect((await paymentState(booking.bookingId, next.id)).booking.status).toBe('confirmed');
		}
		await settle(order);
		const status =
			scenario === 'free' ? 'confirmed' : scenario === 'cancelled' ? 'cancelled' : 'expired';
		expect(await paymentState(f.id, order.id)).toMatchObject({
			booking: { status, refundDue: scenario !== 'free' },
			payment: { status: 'paid' }
		});
		const count = scenario === 'cancelled' ? 0 : 1;
		expect(await held(f.event.id)).toMatchObject({ event: count, session: count, ticket: count });
		expect(await actions('booking.refund_due')).toHaveLength(scenario === 'free' ? 0 : 1);
	}
);
