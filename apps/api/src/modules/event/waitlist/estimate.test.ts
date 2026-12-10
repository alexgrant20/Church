import { expect, test } from 'bun:test';
import { waitlistEstimate } from './estimate';

test('estimates when enough holds expire and returns null when they cannot cover demand', () => {
	const first = { holdUntil: new Date('2026-12-10T10:05:00Z'), places: 1 };
	const second = { holdUntil: new Date('2026-12-10T10:08:00Z'), places: 2 };
	const position = { placesAhead: 2, ownPlaces: 1 };
	expect(waitlistEstimate(position, [second, first], 0)).toEqual(second.holdUntil);
	expect(waitlistEstimate(position, [second], 0)).toBeNull();
});
