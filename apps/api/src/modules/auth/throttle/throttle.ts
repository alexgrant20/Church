import { config } from '../../../config';
import type { Tx } from '../../../db/client';
import { TooManyRequestsError } from '../../../errors';
import { findThrottle, removeThrottle, saveThrottle } from './throttle-repository';

export async function assertNotLocked(identifierHash: string, tx: Tx) {
	const row = await findThrottle(identifierHash, tx);
	if (row?.lockedUntil && row.lockedUntil.getTime() > Date.now()) throw new TooManyRequestsError();
}

export async function registerFailure(identifierHash: string, tx: Tx): Promise<boolean> {
	const row = await findThrottle(identifierHash, tx);
	const now = Date.now();
	if (row?.lockedUntil && row.lockedUntil.getTime() > now) return true;
	const failedCount = row && !row.lockedUntil ? row.failedCount + 1 : 1;
	const locked = failedCount >= config.LOGIN_MAX_FAILED_ATTEMPTS;
	await saveThrottle(tx, identifierHash, failedCount, locked ? new Date(now + 120_000) : null);
	return locked;
}

export function clearFailures(identifierHash: string, tx: Tx): Promise<void> {
	return removeThrottle(tx, identifierHash);
}
