import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { db } from '$lib/server/db/client';
import { loginThrottles } from '$lib/server/db/schema';
import { resetDb } from '$lib/server/db/test/reset';
import { clearFailures, reserveAttempt } from './throttle';

const hash = 'a'.repeat(64);
const allowed = async (n: number) => {
	const out: boolean[] = [];
	for (let i = 0; i < n; i++) out.push(await reserveAttempt(hash));
	return out;
};

describe('login throttle', () => {
	beforeEach(async () => {
		await resetDb();
		vi.useFakeTimers({ toFake: ['Date'] });
	});
	afterEach(() => vi.useRealTimers());

	it('allows 5 attempts, then blocks for 2 minutes', async () => {
		expect(await allowed(6)).toEqual([true, true, true, true, true, false]);
		vi.advanceTimersByTime(2 * 60_000 + 1000);
		expect(await reserveAttempt(hash)).toBe(true);
	});

	it('attempts during a lock do not extend it', async () => {
		await allowed(5);
		vi.advanceTimersByTime(60_000);
		expect(await reserveAttempt(hash)).toBe(false);
		vi.advanceTimersByTime(60_000 + 1000);
		expect(await reserveAttempt(hash)).toBe(true);
	});

	it('starts counting afresh once a lock has expired', async () => {
		await allowed(5);
		vi.advanceTimersByTime(2 * 60_000 + 1000);
		expect(await allowed(5)).toEqual([true, true, true, true, true]);
	});

	it('lets only 5 of many parallel attempts through', async () => {
		const results = await Promise.all(Array.from({ length: 30 }, () => reserveAttempt(hash)));
		expect(results.filter(Boolean)).toHaveLength(5);
	});

	it('clears the row', async () => {
		await reserveAttempt(hash);
		await clearFailures(hash);
		expect(await db.select().from(loginThrottles)).toEqual([]);
	});
});
