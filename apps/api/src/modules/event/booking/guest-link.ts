import { timingSafeEqual } from 'node:crypto';
import { NotFoundError } from '../../../errors';
import { tokenHash } from '../../auth/identifier';
import type { BookingRow } from './repository';

export function guestTokenHash(token?: string) {
	if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new NotFoundError();
	return Buffer.from(tokenHash(token), 'hex');
}

type GuestHashes = Pick<BookingRow, 'accessTokenHash' | 'previousAccessTokenHash'>;
const emptyHash = Buffer.alloc(32);

export function assertGuestHash(booking: GuestHashes, hash: Buffer) {
	const { accessTokenHash, previousAccessTokenHash } = booking;
	const current = timingSafeEqual(
		accessTokenHash?.length === hash.length ? accessTokenHash : emptyHash,
		hash
	);
	const previous = timingSafeEqual(
		previousAccessTokenHash?.length === hash.length ? previousAccessTokenHash : emptyHash,
		hash
	);
	if (
		!(accessTokenHash?.length === hash.length && current) &&
		!(previousAccessTokenHash?.length === hash.length && previous)
	)
		throw new NotFoundError();
}

export function assertGuestToken(booking: BookingRow, token?: string) {
	if (booking.bookerPersonId) throw new NotFoundError();
	assertGuestHash(booking, guestTokenHash(token));
}
