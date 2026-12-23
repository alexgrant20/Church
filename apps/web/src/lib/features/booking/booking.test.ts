import { expect, test } from 'bun:test';
import { priceBooking, type BookingInput, type EventDetail } from '@grii/shared';
import {
	blankDraft,
	counterBody,
	joinsWaitlist,
	prepareTickets,
	sellableTickets,
	stepCount,
	type DraftPerson
} from './booking';

test('booking skips Questions when there are none', () => {
	expect(stepCount({ questions: [] })).toBe(3);
	expect(stepCount({ questions: [{ id: 'one' }] })).toBe(4);
});

const event = {
	timezone: 'Asia/Jakarta',
	onlinePayment: false,
	sessions: [{ id: 'morning', startsAt: '2027-07-11T19:00:00Z' }],
	ticketTypes: [
		{ id: 'child', minAge: null, maxAge: 5, price: 0 },
		{ id: 'general', minAge: 6, maxAge: null, price: 100 }
	],
	addOns: [{ id: 'lunch' }]
} as EventDetail;

const guest: DraftPerson = {
	key: 'guest',
	displayName: 'Guest',
	name: '  Guest  ',
	birthDate: '2021-07-12',
	ticketTypeId: 'child',
	addOns: [{ addOnId: 'lunch' }, { addOnId: 'removed' }],
	answers: [{ questionId: 'question', value: '  ' }]
};

test('counter body allows a guest without consent or contact details and strips UI fields', () => {
	const draft = { ...blankDraft(event), people: [guest] };
	expect(counterBody(draft)).toEqual({
		sessionId: 'morning',
		guest: { name: 'Guest', email: undefined, phone: undefined, address: undefined },
		people: [
			{
				personId: undefined,
				name: 'Guest',
				birthDate: guest.birthDate,
				ticketTypeId: 'child',
				addOns: guest.addOns,
				answers: []
			}
		],
		answers: []
	});
	expect(
		counterBody({ ...draft, people: [{ ...guest, personId: 'member' }] }).guest
	).toBeUndefined();
});

test('counter can sell a paid ticket without online payment and uses age on the branch date', () => {
	const draft = blankDraft(event);
	expect(sellableTickets(event, draft, guest, false)).toEqual([]);
	expect(sellableTickets(event, draft, guest, true).map(({ id }) => id)).toEqual(['general']);
});

test('preparing tickets replaces an ineligible choice and drops removed add-ons', () => {
	const draft = { ...blankDraft(event), people: [{ ...guest }] };
	prepareTickets(event, draft, true);
	expect(draft.people[0]).toMatchObject({
		ticketTypeId: 'general',
		addOns: [{ addOnId: 'lunch' }]
	});
	prepareTickets(event, draft, false);
	expect(draft.people[0].ticketTypeId).toBe('');
});

test('the review uses the shared early-bird and add-on totals', () => {
	const cutoff = '2027-08-22T23:00:00.000Z';
	const event = {
		ticketTypes: [{ id: 'ticket', price: 100, earlyPrice: 80, earlyUntil: cutoff }],
		addOns: [{ id: 'lunch', price: 30, choices: null }]
	} as EventDetail;
	const input: BookingInput = {
		sessionId: 'morning',
		people: [{ ticketTypeId: 'ticket', addOns: [{ addOnId: 'lunch' }], answers: [] }],
		answers: []
	};
	expect(priceBooking(event, input, new Date(Date.parse(cutoff) - 1)).total).toBe(110);
	expect(priceBooking(event, input, new Date(cutoff)).total).toBe(130);
});

test('a booking joins the waitlist when any part has fewer places than it needs', () => {
	const roomy = {
		...event,
		full: false,
		placesLeft: null,
		sessions: event.sessions.map((session) => ({ ...session, placesLeft: 1 })),
		ticketTypes: event.ticketTypes.map((ticket) => ({ ...ticket, placesLeft: null })),
		addOns: event.addOns.map((addOn) => ({ ...addOn, price: 0, placesLeft: 2 }))
	};
	const person = { ...guest, addOns: [{ addOnId: 'lunch' }] };
	const draft = { ...blankDraft(roomy), people: [person] };
	expect(joinsWaitlist(roomy, draft)).toBe(false);
	expect(joinsWaitlist({ ...roomy, full: true }, draft)).toBe(true);
	expect(joinsWaitlist(roomy, { ...draft, people: [person, person] })).toBe(true);
	const lastPlace = {
		...roomy,
		placesLeft: 1,
		sessions: roomy.sessions.map((session) => ({ ...session, placesLeft: null }))
	};
	expect(joinsWaitlist(lastPlace, draft)).toBe(false);
	expect(joinsWaitlist(lastPlace, { ...draft, people: [person, person] })).toBe(true);
	const noLunch = { ...roomy, addOns: roomy.addOns.map((addOn) => ({ ...addOn, placesLeft: 0 })) };
	expect(joinsWaitlist(noLunch, draft)).toBe(true);
});
