import { expect, test } from 'bun:test';
import { eventInput, eventPatch } from './event';
import { addOnInput, questionInput, sessionInput, ticketTypeInput } from './event-parts';

test('event creation applies defaults and patches retain only supplied fields', () => {
	const body = {
		branchId: '019404c4-0443-7239-a11e-be208bde1522',
		title: 'Retreat',
		location: 'Hall',
		bookingOpensAt: '2027-01-01T00:00:00Z',
		bookingClosesAt: '2027-02-01T00:00:00Z'
	};
	expect(eventInput.parse(body)).toMatchObject({
		audience: 'public',
		quota: null,
		maxPeoplePerBooking: 10,
		oneBookingPerPerson: true,
		namesRequired: true,
		askAddress: false,
		alsoBranchIds: []
	});
	expect(eventInput.safeParse({ ...body, bookingClosesAt: body.bookingOpensAt }).success).toBe(
		false
	);
	expect(eventPatch.parse({ title: 'Changed' })).toEqual({ title: 'Changed' });
});

test('event part schemas normalize optional fields and choices', () => {
	expect(
		sessionInput.parse({
			name: 'Saturday',
			startsAt: '2027-02-02T00:00:00Z',
			endsAt: '2027-02-03T00:00:00Z'
		})
	).toMatchObject({ location: null, capacity: null });
	expect(ticketTypeInput.parse({ name: 'General', price: 0 })).toMatchObject({
		earlyPrice: null,
		earlyUntil: null,
		minAge: null,
		maxAge: null,
		quota: null
	});
	expect(
		addOnInput.parse({ name: 'Shirt', price: 0, choices: [' Small ', 'Large'] }).choices
	).toEqual(['Small', 'Large']);
	expect(questionInput.parse({ label: 'Allergies', kind: 'text' })).toMatchObject({
		choices: null,
		required: false,
		perPerson: false
	});
});
