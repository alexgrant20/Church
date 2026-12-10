import { expect, test } from 'bun:test';
import { ValidationError } from '../../../errors';
import { partFields, validateEarlyBird } from './parts-validation';
import { placesLeft } from './public-view';
import { validatePublishParts } from './publish';

test('publish accepts closing at the last live session end', () => {
	const bookingClosesAt = new Date('2027-02-01T00:00:00Z');
	const later = new Date('2027-02-02T00:00:00Z');
	const earlier = new Date('2027-01-31T00:00:00Z');
	const ticketTypes = [{}];
	expect(() =>
		validatePublishParts(
			{ bookingClosesAt },
			{
				sessions: [{ endsAt: earlier }, { endsAt: later }],
				ticketTypes
			}
		)
	).not.toThrow();
	expect(() =>
		validatePublishParts({ bookingClosesAt }, { sessions: [{ endsAt: earlier }], ticketTypes })
	).toThrow(ValidationError);
	expect(() =>
		validatePublishParts(
			{ bookingClosesAt },
			{ sessions: [{ endsAt: bookingClosesAt }], ticketTypes }
		)
	).not.toThrow();
});

test('part patches revalidate combined fields and strip database-controlled fields', () => {
	const startsAt = new Date('2027-02-01T00:00:00Z');
	const endsAt = new Date('2027-02-02T00:00:00Z');
	const before = { name: 'Session', startsAt, endsAt, capacity: 7 };
	expect(partFields('sessions', { name: 'Changed', heldCount: 6 }, before)).toEqual({
		...before,
		name: 'Changed',
		location: null
	});
	expect(() => partFields('sessions', { startsAt: endsAt.toISOString() }, before)).toThrow();
});

test('early-bird end must precede the first session when one exists', () => {
	const first = new Date('2027-02-01T00:00:00Z');
	const before = new Date(first.getTime() - 1);
	expect(() => validateEarlyBird(undefined, first)).not.toThrow();
	expect(() => validateEarlyBird(first, null)).not.toThrow();
	expect(() => validateEarlyBird(first, before)).not.toThrow();
	expect(() => validateEarlyBird(first, first)).toThrow(ValidationError);
});

test('availability preserves unlimited capacity and floors remaining places at zero', () => {
	expect(placesLeft(null, 100)).toBeNull();
	expect(placesLeft(5, 2)).toBe(3);
	expect(placesLeft(5, 6)).toBe(0);
});
