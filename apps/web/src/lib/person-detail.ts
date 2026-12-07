import { personInput, personParams, type PersonInput } from '@grii/shared';
import { api, ApiError, call } from './api';
import { formatBirthDate } from './format';
import { m } from './paraglide/messages.js';

export async function getPerson(id: string) {
	if (!personParams.safeParse({ id }).success) throw new ApiError(404, 'error_not_found');
	const person = await call(api.people({ id }).get());
	return { ...person, updatedAt: new Date(person.updatedAt).toISOString() };
}

export type PersonDetail = Awaited<ReturnType<typeof getPerson>>;

export const personLabels = {
	fullName: m.full_name,
	nickname: m.nickname,
	sex: m.sex,
	birthDate: m.birth_date,
	phone: m.phone,
	email: m.email,
	addressLine: m.address,
	city: m.city,
	householdRelation: m.household_relation
} satisfies Record<keyof PersonInput, () => string>;

export function personValue(field: keyof PersonInput, value: string | null | undefined) {
	if (!value) return m.missing_value();
	if (field === 'birthDate') return formatBirthDate(value);
	if (field === 'sex' || field === 'householdRelation') {
		const result = personInput.shape[field].safeParse(value);
		if (result.success) return m[result.data]();
	}
	return value;
}
