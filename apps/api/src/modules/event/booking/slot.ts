import { config } from '../../../config';
import { BusyError } from '../../../errors';

let available = config.DATABASE_POOL_SIZE;
const queue = new Set<() => void>();

async function acquire() {
	if (available > 0) {
		available--;
		return;
	}
	await new Promise<void>((resolve, reject) => {
		const wake = () => {
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(() => {
			queue.delete(wake);
			reject(new BusyError());
		}, 5000);
		queue.add(wake);
	});
}

export async function withBookingSlot<T>(work: () => Promise<T>): Promise<T> {
	await acquire();
	try {
		return await work();
	} finally {
		const next = queue.values().next().value;
		if (next) {
			queue.delete(next);
			next();
		} else available++;
	}
}

// Admit callers in order, with at most one caller waiting on the preceding event row lock.
const eventQueues = new Map<string, Promise<void>>();

export async function withEventBookingSlot<T>(
	eventId: string,
	work: (locked: () => void) => Promise<T>
) {
	const prior = eventQueues.get(eventId);
	const done = Promise.withResolvers<void>();
	const tail = prior ? prior.then(() => done.promise) : done.promise;
	eventQueues.set(eventId, tail);
	let timeout: ReturnType<typeof setTimeout> | undefined;
	try {
		if (prior)
			await Promise.race([
				prior,
				new Promise<never>((_, reject) => {
					timeout = setTimeout(() => reject(new BusyError()), 5000);
				})
			]);
		return await withBookingSlot(() => work(done.resolve));
	} finally {
		clearTimeout(timeout);
		done.resolve();
		void tail.then(() => {
			if (eventQueues.get(eventId) === tail) eventQueues.delete(eventId);
		});
	}
}
