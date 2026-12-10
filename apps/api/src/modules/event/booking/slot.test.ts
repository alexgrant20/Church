import { beforeEach, expect, test } from 'bun:test';
import { config } from '../../../config';
import { resetDb } from '../../../db/test-setup';
import { request } from '../../person/test-fixtures';
import { bookingFixture } from './test-fixtures';
import { withBookingSlot } from './slot';

beforeEach(resetDb);

test('a full booking pool rejects a waiting caller after five seconds', async () => {
	const f = await bookingFixture();
	const gate = Promise.withResolvers<void>();
	const holders = Array.from({ length: config.DATABASE_POOL_SIZE }, () =>
		withBookingSlot(() => gate.promise)
	);
	try {
		const response = await request('POST', 'events/' + f.event.id + '/bookings', '', f.guest());
		expect(response.status).toBe(503);
		expect(await response.json()).toMatchObject({ code: 'error_busy' });
	} finally {
		gate.resolve();
		await Promise.all(holders);
	}
}, 7000);
