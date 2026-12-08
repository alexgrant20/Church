import { expect, test } from 'bun:test';
import { nextAttemptAt } from './schedule';

const minute = 60_000;
const created = new Date('2026-12-08T00:00:00Z');

test('failed sends retry after 1, 5, 15 and 60 minutes, then every 6 hours', () => {
	const now = new Date(created.getTime() + 10 * minute);
	const delays = [1, 2, 3, 4, 5, 9].map(
		(attempts) => (nextAttemptAt(attempts, created, now)!.getTime() - now.getTime()) / minute
	);
	expect(delays).toEqual([1, 5, 15, 60, 360, 360]);
});

test('sending gives up after three days', () => {
	const late = new Date(created.getTime() + 3 * 24 * 60 * minute - 30 * minute);
	expect(nextAttemptAt(12, created, late)).toBeNull();
});
