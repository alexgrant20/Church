import { expect, test } from 'bun:test';
import type { BookingInput } from '@grii/shared';
import { checkAnswers, checkPeople } from './validate';

const event = {
	audience: 'public',
	maxPeoplePerBooking: 10,
	namesRequired: true,
	sessions: [{ id: 'morning', startsAt: '2027-08-22T23:00:00.000Z' }],
	ticketTypes: [{ id: 'child', minAge: null, maxAge: 1 }],
	questions: [{ id: 'allergy', perPerson: true, required: true, kind: 'text', choices: null }],
	addOns: []
} as const satisfies Parameters<typeof checkPeople>[0] & Parameters<typeof checkAnswers>[0];
const child = {
	name: 'Child',
	birthDate: '2025-08-23',
	ticketTypeId: 'child',
	addOns: [],
	answers: []
};
const input: BookingInput = { sessionId: 'morning', people: [child], answers: [] };

function problem(run: () => void, fields: Record<string, string>) {
	try {
		run();
	} catch (error) {
		expect(error).toMatchObject({ fields });
		return;
	}
	throw new Error('Expected validation to fail');
}

test('age is evaluated on the local session date', () => {
	problem(() => checkPeople(event, input, [], 'guest', 'Asia/Jakarta'), {
		'people.0.birthDate': 'error_age_range'
	});
});

test('the event limits people per booking', () => {
	problem(
		() =>
			checkPeople(event, { ...input, people: Array(11).fill(child) }, [], 'guest', 'Asia/Jakarta'),
		{
			people: 'error_too_many'
		}
	);
});

test('required answers are indexed per person', () => {
	const answered = { ...child, answers: [{ questionId: 'allergy', value: 'None' }] };
	problem(() => checkAnswers(event, { ...input, people: [answered, child] }), {
		'people.1.answers.allergy': 'error_required'
	});
});

test('a member may only select register people in their household', () => {
	problem(
		() =>
			checkPeople(
				event,
				{ ...input, people: [{ ...child, personId: 'other' }] },
				[],
				'member',
				'Asia/Jakarta'
			),
		{
			'people.0.personId': 'error_not_household'
		}
	);
});
