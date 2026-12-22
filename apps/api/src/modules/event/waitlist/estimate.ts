import type { WaitlistView } from '@grii/shared';
import { ConflictError, NotFoundError } from '../../../errors';
import { getSetting } from '../../settings/service';
import type { Actor } from '../../scope/actor';
import { getReadableBranchIds } from '../../scope/scope';
import { findBookingRow } from '../booking/list-repository';
import { positionSnapshot } from './position-repository';

type Position = { placesAhead: number; ownPlaces: number };
type Hold = { holdUntil: Date; places: number };
type Limit = Position & { holds: { holdUntil: string; places: number }[]; free: number };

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

// Every full limit must open up, so the slowest one decides; a limit nothing can free has no time.
export function limitsEstimate(limits: Limit[], now: Date) {
	const times = limits
		.filter(({ placesAhead, ownPlaces, free }) => free < placesAhead + ownPlaces)
		.map(({ holds, free, ...position }) =>
			waitlistEstimate(
				position,
				holds.map(({ holdUntil, places }) => ({
					holdUntil: new Date(Math.max(+new Date(holdUntil), +now)),
					places
				})),
				free
			)
		);
	return times.reduce(
		(latest, time) => (latest && time ? (time > latest ? time : latest) : null),
		times[0] ?? null
	);
}

export async function readWaitlist(id: string, now = new Date()): Promise<WaitlistView> {
	const snapshot = await positionSnapshot(id);
	if (!snapshot) throw new ConflictError('error_booking_not_waitlisted');
	const { position, placesAhead, parts } = snapshot;
	const estimate = limitsEstimate([snapshot, ...parts], now);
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
