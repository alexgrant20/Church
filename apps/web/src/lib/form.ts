import { tick } from 'svelte';
import type { ZodError } from 'zod';

export type FieldErrors = Record<string, string>;

export function issueFields(error: ZodError): FieldErrors {
	const fields: FieldErrors = {};
	for (const issue of error.issues) fields[issue.path.join('.')] ??= issue.message;
	return fields;
}

export async function focusFirstInvalid(form: HTMLFormElement) {
	await tick();
	const invalid = form.querySelector<HTMLElement>('[aria-invalid="true"]');
	const control = invalid?.querySelector<HTMLElement>('[role="spinbutton"], [role="radio"]');
	(control ?? invalid)?.focus();
}
