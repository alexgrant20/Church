import { registrationInput } from '@grii/shared';
import type { FieldErrors } from '$lib/utils/form';
import { blankPerson, distributeErrors, type PersonDraft } from '../people/person-form';

export type RegisterBlock = { key: number; value: PersonDraft; errors: FieldErrors };

let sequence = 0;

// Families usually live together, so each added person starts at the registrant's address.
export function emptyPerson(copyFrom?: PersonDraft): RegisterBlock {
	const value = blankPerson();
	if (copyFrom) {
		const { addressLine, countryCode, provinceCode, cityCode, provinceName, cityName } = copyFrom;
		Object.assign(value, {
			addressLine,
			countryCode,
			provinceCode,
			cityCode,
			provinceName,
			cityName
		});
	}
	return { key: sequence++, value, errors: {} };
}

export function toPayload(blocks: RegisterBlock[]) {
	// NIK is only the form's default choice; without a number there is no identity to send.
	return {
		people: blocks.map(({ value }, i) => ({
			...value,
			identityType: value.identityNumber ? value.identityType : null,
			isRegistrant: i === 0
		}))
	};
}

// Returns the per-person errors, or null when the draft is valid; `form` holds errors with no person.
export function checkDraft(blocks: RegisterBlock[]) {
	const parsed = registrationInput.safeParse(toPayload(blocks));
	if (parsed.success) return null;
	const fields: FieldErrors = {};
	for (const issue of parsed.error.issues) fields[issue.path.join('.')] ??= issue.message;
	return spread(fields, blocks);
}

export function spread(fields: FieldErrors, blocks: RegisterBlock[]) {
	const people = blocks.map((block) => block.value);
	const errors = distributeErrors(fields, people);
	return { people: errors, form: fields.people };
}
