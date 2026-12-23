import { randomInt, timingSafeEqual } from 'node:crypto';
import { inTransaction, type Tx } from '../../../db/client';
import { TooManyRequestsError, UnauthorizedError } from '../../../errors';
import { codeHash, newToken, tokenHash } from '../identifier';
import { findAccount } from '../repository';
import {
	findLiveCode,
	lockCodeOwner,
	recentCodes,
	replaceCode,
	updateCode,
	type Purpose
} from './otp-repository';

const minute = 60_000;
const maxAttempts = 5;

export async function issueCode(tx: Tx, personId: string, purpose: Purpose) {
	await lockCodeOwner(tx, personId);
	const now = Date.now();
	const today = await recentCodes(tx, personId, purpose, new Date(now - 24 * 60 * minute));
	const since = (minutes: number) =>
		today.filter((row) => row.createdAt.getTime() > now - minutes * minute).length;
	// Five guesses per code, so ten codes a day keep code guessing below ~2% a year.
	if (today.length >= 10) throw new TooManyRequestsError('error_daily_codes');
	const resetTooSoon = purpose === 'password' && since(2) > 0;
	if (since(15) >= 3 || resetTooSoon) {
		throw new TooManyRequestsError();
	}
	const challengeToken = newToken();
	const code = String(randomInt(1_000_000)).padStart(6, '0');
	await replaceCode(tx, {
		personId,
		purpose,
		challengeHash: tokenHash(challengeToken),
		codeHash: codeHash(challengeToken, code),
		createdAt: new Date(now),
		expiresAt: new Date(now + 5 * minute)
	});
	return { code, challengeToken };
}

export async function checkCode(tx: Tx, challengeToken: string, code: string, purpose: Purpose) {
	const row = await findLiveCode(tx, tokenHash(challengeToken), purpose, maxAttempts);
	if (!row) throw new UnauthorizedError('error_code_invalid');
	if (
		!timingSafeEqual(
			Buffer.from(row.hash, 'hex'),
			Buffer.from(codeHash(challengeToken, code), 'hex')
		)
	) {
		await updateCode(tx, row.id, { attempts: row.attempts + 1 });
		throw new UnauthorizedError('error_code_invalid');
	}
	await updateCode(tx, row.id, { consumedAt: new Date() });
	return row.personId;
}

export async function withVerifiedCode<T>(
	challengeToken: string,
	code: string,
	purpose: Purpose,
	work: (tx: Tx, personId: string) => Promise<T>
) {
	const result = await inTransaction(async (tx) => {
		let personId: string;
		try {
			personId = await checkCode(tx, challengeToken, code, purpose);
		} catch (error) {
			// Raising this after commit preserves the wrong-code attempt.
			if (error instanceof UnauthorizedError) return error;
			throw error;
		}
		const account = await findAccount(tx, { personId });
		if (!account || (purpose === 'login' && !account.passwordHash))
			return new UnauthorizedError('error_code_invalid');
		return work(tx, personId);
	});
	if (result instanceof UnauthorizedError) throw result;
	return result;
}
