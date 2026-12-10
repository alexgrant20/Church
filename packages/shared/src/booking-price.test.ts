import { expect, test } from 'bun:test';
import type { BookingInput } from './booking';
import type { EventDetail } from './event';
import { priceBooking } from './booking-price';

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

test('early bird ends at the cutoff and the total includes add-ons', () => {
	const early = priceBooking(event, input, new Date(Date.parse(cutoff) - 1000));
	expect(early).toMatchObject({
		lines: [
			{ index: 0, ticketTypeId: 'ticket', price: 80, addOns: [{ addOnId: 'lunch', price: 30 }] }
		],
		total: 110,
		needs: { sessionId: 'morning', people: 1, ticketTypes: { ticket: 1 }, addOns: { lunch: 1 } }
	});
	expect(priceBooking(event, input, new Date(cutoff)).total).toBe(130);
});
