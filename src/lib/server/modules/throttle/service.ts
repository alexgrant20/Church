import { keyedHash } from '$lib/server/crypto';
import { hitThrottle } from './repository';

// Counts one hit for `key` and says how many there were in the current window.
export const countHit = (key: string, windowMs: number, now = new Date()) =>
	hitThrottle(keyedHash(key), now, windowMs);
