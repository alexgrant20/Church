import { getLocale } from './paraglide/runtime.js';

const birthDate = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeZone: 'UTC' });

export function formatBirthDate(value: string) {
	return birthDate.format(new Date(value));
}
