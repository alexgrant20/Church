import { TooManyRequestsError } from '../../../errors';
import { keyedHash } from '../../../lib/crypto';
import { countBookingHits } from './repository';

type Attempt = { keys: string[]; resolve: () => void; reject: (reason: unknown) => void };
const pending: Attempt[] = [];
let writing = false;

async function countAttempts(attempts: Attempt[]) {
	const byKey = new Map<string, Attempt[]>();
	for (const attempt of attempts) {
		for (const key of attempt.keys) {
			const group = byKey.get(key) ?? [];
			group.push(attempt);
			byKey.set(key, group);
		}
	}
	try {
		const counted = await countBookingHits(
			[...byKey].map(([ipHash, group]) => ({ ipHash, count: group.length }))
		);
		const blocked = new Set<Attempt>();
		for (const { ipHash, count } of counted) {
			const group = byKey.get(ipHash)!;
			const previous = count - group.length;
			for (const [index, attempt] of group.entries()) {
				if (previous + index + 1 > 10) blocked.add(attempt);
			}
		}
		for (const attempt of attempts) {
			if (blocked.has(attempt)) attempt.reject(new TooManyRequestsError('error_too_many_attempts'));
			else attempt.resolve();
		}
	} catch (error) {
		for (const attempt of attempts) attempt.reject(error);
	}
}

async function drainAttempts() {
	try {
		while (pending.length) await countAttempts(pending.splice(0, 64));
	} finally {
		writing = false;
	}
}

export function countBookingAttempt(ip: string, personId?: string) {
	const keys = [keyedHash('ip:' + ip).toString('hex')];
	if (personId) keys.push(keyedHash('person:' + personId).toString('hex'));
	const result = Promise.withResolvers<void>();
	pending.push({ keys, resolve: result.resolve, reject: result.reject });
	if (!writing) {
		writing = true;
		void drainAttempts();
	}
	return result.promise;
}
