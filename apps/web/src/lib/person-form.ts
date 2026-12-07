import { personInput, type PersonInput } from '@grii/shared';
import { tick } from 'svelte';
import type { ZodError } from 'zod';

export type PersonDraft = Omit<PersonInput, 'sex' | 'householdRelation'> & {
	sex: PersonInput['sex'] | '';
	householdRelation: PersonInput['householdRelation'] | '';
};
export type FieldErrors = Record<string, string>;

export function issueFields(error: ZodError): FieldErrors {
	const fields: FieldErrors = {};
	for (const issue of error.issues) fields[issue.path.join('.')] ??= issue.message;
	return fields;
}

export function blankPerson(): PersonDraft {
	return { fullName: '', sex: '', birthDate: '', addressLine: '', city: '', householdRelation: '' };
}

export function personError(field: string, code: string, value: PersonDraft) {
	if (field === 'fullName' && code === 'error_required') return 'error_name_required';
	if (code !== 'error_invalid') return code;
	if (field === 'birthDate') return 'error_birth_date';
	if (field === 'sex' && !value.sex) return 'error_sex_required';
	if (field === 'householdRelation' && !value.householdRelation) return 'error_relation_required';
	if (field === 'phone') return 'error_phone_invalid';
	return code;
}

export function distributeErrors(fields: FieldErrors, people: PersonDraft[]) {
	const errors = people.map((): FieldErrors => ({}));
	for (const [path, code] of Object.entries(fields)) {
		const indexed = /^people\.(\d+)\.(\w+)$/.exec(path);
		const field = indexed?.[2] ?? path;
		let index = indexed ? Number(indexed[1]) : 0;
		if (!indexed && code === 'error_head_exists') {
			// The unique-index error has no row number. Mark the second head in entry order.
			const heads = people.flatMap((person, i) => (person.householdRelation === 'head' ? [i] : []));
			index = heads[1] ?? heads[0] ?? 0;
		}
		if (errors[index] && Object.hasOwn(personInput.shape, field))
			errors[index][field] = personError(field, code, people[index]);
	}
	return errors;
}

export async function focusFirstInvalid(form: HTMLFormElement) {
	await tick();
	const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"]');
	const control = invalid?.querySelector<HTMLElement>('[role="spinbutton"], [role="radio"]');
	(control ?? invalid)?.focus();
}
