import { bookingInput, type EventDetail } from '@grii/shared';
import { issueFields, type FieldErrors } from '$lib/utils/form';
import { bookingBody, fittingTickets, type Draft, type Mode } from './booking';

const whoPerson = bookingInput.shape.people.element.pick({
	personId: true,
	name: true,
	birthDate: true
});
const whoInput = bookingInput.pick({ sessionId: true, guest: true }).extend({
	people: whoPerson.array().min(1, 'error_required')
});
const answerValue = bookingInput.shape.answers.element.shape.value;

export function validateWho(event: EventDetail, draft: Draft, mode: Mode): FieldErrors {
	const result = whoInput.safeParse(bookingBody(draft, mode));
	const errors = result.success ? {} : issueFields(result.error);
	if (mode === 'guest' && !draft.guest.email?.trim()) errors['guest.email'] = 'error_required';
	if (mode === 'guest' && event.askAddress && !draft.guest.address?.trim())
		errors['guest.address'] = 'error_required';
	for (const [index, person] of draft.people.entries()) {
		if (person.personId) continue;
		if (event.namesRequired && !person.name?.trim())
			errors['people.' + index + '.name'] = 'error_required';
		if (
			!person.birthDate &&
			event.ticketTypes.every(({ minAge, maxAge }) => minAge !== null || maxAge !== null)
		)
			errors['people.' + index + '.birthDate'] = 'error_required';
	}
	return errors;
}

export function validateTickets(event: EventDetail, draft: Draft): FieldErrors {
	const errors: FieldErrors = {};
	for (const [index, person] of draft.people.entries()) {
		if (!fittingTickets(event, draft, person).some(({ id }) => id === person.ticketTypeId))
			errors['people.' + index + '.ticketTypeId'] = 'error_required';
		for (const [extraIndex, extra] of person.addOns.entries()) {
			const options = event.addOns.find(({ id }) => extra.addOnId === id)?.choices;
			if (options && !options.includes(extra.choice ?? ''))
				errors['people.' + index + '.addOns.' + extraIndex + '.choice'] = 'error_required';
		}
	}
	return errors;
}

export function validateQuestions(event: EventDetail, draft: Draft): FieldErrors {
	const errors: FieldErrors = {};
	for (const question of event.questions) {
		function checkAnswer(answers: Draft['answers'], field: string) {
			const value = answers.find(({ questionId }) => questionId === question.id)?.value.trim();
			if (!value) {
				if (question.required) errors[field] = 'error_required';
				return;
			}
			const result = answerValue.safeParse(value);
			if (!result.success) errors[field] = result.error.issues[0].message;
		}
		if (question.perPerson) {
			for (const [index, person] of draft.people.entries())
				checkAnswer(person.answers, 'people.' + index + '.answers.' + question.id);
		} else checkAnswer(draft.answers, 'answers.' + question.id);
	}
	return errors;
}
