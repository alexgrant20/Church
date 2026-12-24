import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { auditLogs, payments } from '../../../db/schema';
import { eq } from 'drizzle-orm';
import { resetDb } from '../../../db/test-setup';
import { ForbiddenError } from '../../../errors';
import { request, callerAt } from '../../person/test-fixtures';
import { bookingFixture, held, memberCookie } from './test-fixtures';
import { createBooking } from './service';
import { cancelBooking } from './cancel';

beforeEach(resetDb);

test('a Booker cannot cancel a confirmed paid booking and staff record the refund and reason', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member();
	const booking = await createBooking(actor, f.event.id, input, callerAt('one'));
	await db.insert(payments).values({
		bookingId: booking.bookingId,
		status: 'paid',
		provider: 'counter',
		method: 'cash',
		amount: 12
	});
	await expect(cancelBooking(actor, booking.bookingId, {})).rejects.toBeInstanceOf(ForbiddenError);
	const cookie = await memberCookie(actor.personId);
	expect(
		(await request('POST', 'bookings/' + booking.bookingId + '/cancel', cookie, {})).status
	).toBe(403);
	expect(await cancelBooking(f.admin.actor, booking.bookingId, { reason: 'Duplicate' })).toEqual({
		status: 'cancelled',
		refundDue: true
	});
	expect(await held(f.event.id)).toMatchObject({ event: 0, session: 0, ticket: 0 });
	const logs = await db.select().from(auditLogs).where(eq(auditLogs.entityId, booking.bookingId));
	expect(logs).toContainEqual(
		expect.objectContaining({
			action: 'booking.cancelled',
			diff: expect.objectContaining({ cancelReason: { before: null, after: 'Duplicate' } })
		})
	);
});

test('the partial unique index stops duplicate attendees within a concurrent booking race', async () => {
	const f = await bookingFixture();
	const { actor, input } = await f.member();
	const results = await Promise.allSettled([
		createBooking(actor, f.event.id, input, callerAt('one')),
		createBooking(actor, f.event.id, input, callerAt('two'))
	]);
	expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
	expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
		reason: { fields: { people: 'error_already_booked' } }
	});
});
