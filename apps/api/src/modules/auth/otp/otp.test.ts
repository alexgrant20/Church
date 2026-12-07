import { beforeEach, expect, test } from 'bun:test';
import { db } from '../../../db/client';
import { otpCodes } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { TooManyRequestsError } from '../../../errors';
import { checkCode, issueCode } from './otp';
import { seedStaff } from '../test-fixtures';

beforeEach(resetDb);

const issue = (personId: string, purpose: 'login' | 'password' = 'login') =>
	db.transaction((tx) => issueCode(tx, personId, purpose));

function verify(
	issued: { challengeToken: string; code: string },
	purpose: 'login' | 'password' = 'login'
) {
	return db.transaction((tx) => checkCode(tx, issued.challengeToken, issued.code, purpose));
}

test('a code is bound to its challenge and purpose and can be consumed once', async () => {
	const { personId } = await seedStaff();
	const issued = await issue(personId);
	expect(issued.code).toMatch(/^\d{6}$/);
	await expect(verify(issued, 'password')).rejects.toThrow('error_code_invalid');
	await expect(verify({ ...issued, challengeToken: 'different' })).rejects.toThrow(
		'error_code_invalid'
	);
	const results = await Promise.allSettled([verify(issued), verify(issued)]);
	expect(results.filter((r) => r.status === 'fulfilled')).toEqual([
		{ status: 'fulfilled', value: personId }
	]);
	await expect(verify(issued)).rejects.toThrow('error_code_invalid');
});

test('new login codes replace previous ones, and an expired code is refused', async () => {
	const { personId } = await seedStaff();
	const first = await issue(personId);
	const second = await issue(personId);
	await expect(verify(first)).rejects.toThrow('error_code_invalid');
	await db.update(otpCodes).set({ expiresAt: new Date(Date.now() - 1000) });
	await expect(verify(second)).rejects.toThrow('error_code_invalid');
});

test('concurrent issuance enforces three codes per purpose per rolling fifteen minutes', async () => {
	const { personId } = await seedStaff();
	const results = await Promise.allSettled(Array.from({ length: 4 }, () => issue(personId)));
	expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
	const refused = results.find((r) => r.status === 'rejected');
	expect(refused?.reason).toBeInstanceOf(TooManyRequestsError);
	const resetCode = await issue(personId, 'password');
	await expect(issue(personId, 'password')).rejects.toBeInstanceOf(TooManyRequestsError);
	expect(await verify(resetCode, 'password')).toBe(personId);
	await db.update(otpCodes).set({ createdAt: new Date(Date.now() - 16 * 60_000) });
	expect(await verify(await issue(personId))).toBe(personId);
});

test('password codes are capped at ten per account per rolling day', async () => {
	const { personId } = await seedStaff();
	const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
	await db.insert(otpCodes).values(
		Array.from({ length: 10 }, (_, i) => ({
			personId,
			purpose: 'password' as const,
			codeHash: 'x'.repeat(64),
			challengeHash: String(i).padStart(64, '0'),
			createdAt: hoursAgo(i + 1),
			expiresAt: hoursAgo(i + 1)
		}))
	);
	await expect(issue(personId, 'password')).rejects.toBeInstanceOf(TooManyRequestsError);
	await db.update(otpCodes).set({ createdAt: hoursAgo(25) });
	expect((await issue(personId, 'password')).code).toMatch(/^\d{6}$/);
});
