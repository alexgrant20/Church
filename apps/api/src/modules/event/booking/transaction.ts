import { channel } from 'node:diagnostics_channel';
import { bookingDb, inTransaction, type Tx } from '../../../db/client';
import { withEventBookingSlot } from './slot';

const lockTiming = channel('churchapp.booking.lock');

export function bookingTransaction<T>(
	eventId: string,
	work: (tx: Tx, acquired: () => void) => Promise<T>
) {
	return withEventBookingSlot(eventId, async (locked) => {
		let started: number | undefined;
		try {
			return await inTransaction(
				(tx) =>
					work(tx, () => {
						if (lockTiming.hasSubscribers) started = performance.now();
						locked();
					}),
				bookingDb
			);
		} finally {
			if (started !== undefined) lockTiming.publish(performance.now() - started);
		}
	});
}
