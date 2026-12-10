import type { WaitlistView } from '@grii/shared';
import { ConflictError } from '../../../errors';
import type { Actor } from '../../scope/actor';
import { getBooking } from '../booking/staff-list';
import { positionSnapshot } from './position-repository';

type Position = { placesAhead: number; ownPlaces: number };
type Hold = { holdUntil: Date; places: number };

export function waitlistEstimate(
	{ placesAhead, ownPlaces }: Position,
	holds: Hold[],
	free: number
) {
	const needed = placesAhead + ownPlaces;
	for (const hold of holds.toSorted((a, b) => +a.holdUntil - +b.holdUntil)) {
		free += hold.places;
		if (free >= needed) return hold.holdUntil;
	}
	return null;
}

export async function readWaitlist(id: string, now = new Date()): Promise<WaitlistView> {
	const snapshot = await positionSnapshot(id);
	if (!snapshot) throw new ConflictError('error_booking_not_waitlisted');
	const { position, placesAhead, ownPlaces, holds, free } = snapshot;
	const estimate =
		free >= placesAhead + ownPlaces
			? now
			: waitlistEstimate(
					{ placesAhead, ownPlaces },
					holds.map(({ holdUntil, places }) => ({
						holdUntil: new Date(Math.max(+new Date(holdUntil), +now)),
						places
					})),
					free
				);
	return { position, placesAhead, estimate: estimate?.toISOString() ?? null };
}

export async function getWaitlist(actor: Actor, id: string) {
	await getBooking(actor, id);
	return readWaitlist(id);
}
