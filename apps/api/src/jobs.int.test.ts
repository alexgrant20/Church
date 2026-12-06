import { beforeEach, expect, spyOn, test } from 'bun:test';
import { db } from './db/client';
import { loginThrottles, otpCodes, sessions } from './db/schema';
import { resetDb } from './db/test-setup';
import { startJobs } from './jobs';
import { seedStaff } from './modules/auth/test-fixtures';

beforeEach(resetDb);

const day = 24 * 60 * 60 * 1000;
const staleHash = 'a'.repeat(64);
const liveHash = 'b'.repeat(64);
const recentlyExpiredHash = 'c'.repeat(64);

async function seedAuthData(personId: string) {
	const old = new Date(Date.now() - 2 * day);
	const recent = new Date(Date.now() - 60_000);
	const future = new Date(Date.now() + 60_000);
	await db.insert(sessions).values([
		{ personId, id: staleHash, expiresAt: recent },
		{ personId, id: liveHash, expiresAt: future }
	]);
	const code = {
		personId,
		purpose: 'password' as const,
		codeHash: 'd'.repeat(64),
		createdAt: recent
	};
	await db.insert(otpCodes).values([
		{ ...code, challengeHash: staleHash, createdAt: old, expiresAt: old },
		{ ...code, purpose: 'login', challengeHash: liveHash, expiresAt: future },
		{ ...code, challengeHash: recentlyExpiredHash, expiresAt: recent }
	]);
	await db.insert(loginThrottles).values([
		{ identifierHash: staleHash, updatedAt: old },
		{ identifierHash: liveHash, updatedAt: recent }
	]);
}

test('startup purges expired sessions, day-old codes and idle throttles and schedules a daily repeat', async () => {
	const { personId } = await seedStaff();
	await seedAuthData(personId);
	using schedule = spyOn(globalThis, 'setInterval');
	const timer = await startJobs();
	try {
		expect(schedule.mock.calls.some(([, ms]) => ms === day)).toBe(true);
		expect(await db.select({ id: sessions.id }).from(sessions)).toEqual([{ id: liveHash }]);
		expect(
			await db
				.select({ hash: otpCodes.challengeHash })
				.from(otpCodes)
				.orderBy(otpCodes.challengeHash)
		).toEqual([{ hash: liveHash }, { hash: recentlyExpiredHash }]);
		expect(await db.select({ hash: loginThrottles.identifierHash }).from(loginThrottles)).toEqual([
			{ hash: liveHash }
		]);
	} finally {
		clearInterval(timer);
	}
});
