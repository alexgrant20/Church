import type { WaitlistView } from '@grii/shared';
import { ConflictError, NotFoundError } from '../../../errors';
import { getSetting } from '../../settings/service';
import type { Actor } from '../../scope/actor';
import { getReadableBranchIds } from '../../scope/scope';
import { findBookingRow } from '../booking/list-repository';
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
	return {
		position,
		placesAhead,
		estimate: estimate?.toISOString() ?? null,
		timezone: snapshot.timezone,
		holdMinutes: await getSetting('events.holdMinutes', snapshot.branchId)
	};
}

export async function getWaitlist(actor: Actor, id: string) {
	const [row] = await findBookingRow(id, actor.personId, getReadableBranchIds(actor));
	if (!row) throw new NotFoundError();
	return readWaitlist(id);
}
