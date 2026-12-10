import { expect, test } from 'bun:test';
import { pickOffers } from './offer';

test.each([
	[2, ['b']],
	[3, ['a']]
] as const)('with %i free places, offers whole bookings in arrival order', (free, ids) => {
	const capacity = {
		event: free,
		sessions: { session: free },
		ticketTypes: { ticket: free },
		addOns: {}
	};
	const waiting = [3, 2, 1].map((people, index) => ({
		id: ['a', 'b', 'c'][index],
		createdAt: new Date(index),
		needs: {
			sessionId: 'session',
			people,
			ticketTypes: { ticket: people },
			addOns: {}
		}
	}));
	expect(pickOffers(capacity, waiting.toReversed())).toEqual([...ids]);
});
