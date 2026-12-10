import { expect, test } from 'bun:test';
import { priceBooking, type BookingInput, type EventDetail } from '@grii/shared';
import { stepCount } from './booking';

test('booking skips Questions when there are none', () => {
	expect(stepCount({ questions: [] })).toBe(3);
	expect(stepCount({ questions: [{ id: 'one' }] })).toBe(4);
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
