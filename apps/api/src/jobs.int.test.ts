import { beforeEach, expect, spyOn, test } from 'bun:test';
import { db } from './db/client';
import {
	emailCodes,
	emailOutbox,
	loginThrottles,
	notifications,
	otpCodes,
	sessions
} from './db/schema';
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

async function seedMessages(personId: string) {
	const ago = (days: number) => new Date(Date.now() - days * day);
	const code = { purpose: 'registration' as const, email: 'a@x.id', emailHash: staleHash };
	const mail = { toEmail: 'a@x.id', subject: 'Hello', status: 'sent' as const };
	const notice = { personId, kind: 'addition_declined' as const };
	const codeRow = (challengeHash: string, days: number) => ({
		...code,
		codeHash: staleHash,
		challengeHash,
		expiresAt: ago(days),
		createdAt: ago(days)
	});
	await db.insert(emailCodes).values([codeRow(staleHash, 1.1), codeRow(liveHash, 0.9)]);
	await db.insert(emailOutbox).values([
		{ ...mail, body: 'old', sentAt: ago(31), createdAt: ago(31) },
		{ ...mail, body: 'recent', sentAt: ago(29), createdAt: ago(29) },
		{ ...mail, body: 'unsent', status: 'pending', createdAt: ago(31) }
	]);
	await db.insert(notifications).values([
		{ ...notice, data: { name: 'A', reason: 'old' }, createdAt: ago(91) },
		{ ...notice, data: { name: 'A', reason: 'recent' }, createdAt: ago(89) }
	]);
}

test('startup purges old codes, sent mail and notifications, and starts every timer', async () => {
	const { personId } = await seedStaff();
	await seedMessages(personId);
	using schedule = spyOn(globalThis, 'setInterval');
	await startJobs();
	expect(schedule.mock.calls.map(([, ms]) => ms)).toEqual([60_000, 60_000, day, day]);
	for (const { value: timer } of schedule.mock.results) clearInterval(timer as Timer);
	const codes = await db.select().from(emailCodes);
	expect(codes.map(({ challengeHash }) => challengeHash)).toEqual([liveHash]);
	const mails = await db.select().from(emailOutbox).orderBy(emailOutbox.id);
	expect(mails.map(({ body }) => body)).toEqual(['recent', 'unsent']);
	expect(await db.select().from(notifications)).toMatchObject([{ data: { reason: 'recent' } }]);
});

test('startup purges expired sessions, day-old codes and idle throttles', async () => {
	const { personId } = await seedStaff();
	await seedAuthData(personId);
	const timer = await startJobs();
	try {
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
