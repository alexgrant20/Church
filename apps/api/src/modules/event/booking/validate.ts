import { ageOn, type BookingInput, type EventDetail } from '@grii/shared';
import { ValidationError } from '../../../errors';
import { todayIn } from '../../member/access';

type Booker = 'member' | 'guest' | 'counter';
type RegisterPerson = { personId: string; birthDate: string };
type Ticket = Pick<EventDetail['ticketTypes'][number], 'id' | 'minAge' | 'maxAge'>;
type Question = Pick<
	EventDetail['questions'][number],
	'id' | 'kind' | 'choices' | 'required' | 'perPerson'
>;

function fail(field: string, message: string): never {
	throw new ValidationError({ [field]: message });
}

function checkAge(
	ticket: Ticket,
	birthDate: string | undefined,
	localStart: string,
	field: string
) {
	if (ticket.minAge === null && ticket.maxAge === null) return;
	if (!birthDate) fail(field, 'error_required');
	const age = ageOn(birthDate, localStart);
	if (age < (ticket.minAge ?? 0) || age > (ticket.maxAge ?? Infinity))
		fail(field, 'error_age_range');
}

export function checkPeople(
	event: Pick<EventDetail, 'audience' | 'maxPeoplePerBooking' | 'namesRequired'> & {
		sessions: Pick<EventDetail['sessions'][number], 'id' | 'startsAt'>[];
		ticketTypes: Ticket[];
		addOns: EventDetail['addOns'];
	},
	input: Pick<BookingInput, 'sessionId' | 'people'>,
	household: RegisterPerson[],
	who: Booker,
	timeZone: string
) {
	if (!input.people.length) fail('people', 'error_required');
	if (input.people.length > event.maxPeoplePerBooking) fail('people', 'error_too_many');
	const session = event.sessions.find(({ id }) => id === input.sessionId);
	if (!session) fail('sessionId', 'error_invalid');
	let localStart: string | undefined;
	const seen = new Set<string>();
	for (const [index, person] of input.people.entries()) {
		const field = 'people.' + index;
		const registered = household.find(({ personId }) => personId === person.personId);
		if (person.personId && (who === 'guest' || !registered))
			fail(field + '.personId', who === 'member' ? 'error_not_household' : 'error_invalid');
		if (person.personId && seen.has(person.personId))
			fail(field + '.personId', 'error_already_booked');
		if (person.personId) seen.add(person.personId);
		if (!registered && who === 'member' && event.audience === 'members')
			fail(field + '.personId', 'error_required');
		if (!registered && event.namesRequired && !person.name) fail(field + '.name', 'error_required');
		const ticket = event.ticketTypes.find(({ id }) => id === person.ticketTypeId);
		if (!ticket) fail(field + '.ticketTypeId', 'error_invalid');
		if (ticket.minAge !== null || ticket.maxAge !== null) {
			localStart ??= todayIn(timeZone, new Date(session.startsAt));
			checkAge(ticket, registered?.birthDate ?? person.birthDate, localStart, field + '.birthDate');
		}
		checkAddOns(event, person.addOns, field);
	}
}

function checkAddOns(
	event: Pick<EventDetail, 'addOns'>,
	selections: BookingInput['people'][number]['addOns'],
	path: string
) {
	const seen = new Set<string>();
	for (const [index, { addOnId, choice }] of selections.entries()) {
		const field = path + '.addOns.' + index;
		const extra = event.addOns.find(({ id }) => id === addOnId);
		if (!extra || seen.has(addOnId)) fail(field + '.addOnId', 'error_invalid');
		seen.add(addOnId);
		if (extra.choices?.length && !choice) fail(field + '.choice', 'error_required');
		if (choice && !extra.choices?.includes(choice)) fail(field + '.choice', 'error_invalid');
	}
}

function validateAnswers(questions: Question[], answers: BookingInput['answers'], field: string) {
	const seen = new Set<string>();
	for (const { questionId, value } of answers) {
		const question = questions.find(({ id }) => id === questionId);
		if (!question || seen.has(questionId)) fail(field + questionId, 'error_invalid');
		seen.add(questionId);
		if (
			(question.kind === 'choice' && !question.choices?.includes(value)) ||
			(question.kind === 'yes_no' && value !== 'yes' && value !== 'no')
		)
			fail(field + questionId, 'error_invalid');
	}
	for (const { id, required } of questions)
		if (required && !seen.has(id)) fail(field + id, 'error_required');
}

export function checkAnswers(
	event: { questions: Question[] },
	input: Pick<BookingInput, 'people' | 'answers'>
) {
	validateAnswers(
		event.questions.filter(({ perPerson }) => !perPerson),
		input.answers,
		'answers.'
	);
	const perPerson = event.questions.filter(({ perPerson }) => perPerson);
	for (const [index, person] of input.people.entries())
		validateAnswers(perPerson, person.answers, 'people.' + index + '.answers.');
}
