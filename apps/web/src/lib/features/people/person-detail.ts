import { branchUpdateInput, personParams, type PersonInput } from '@grii/shared';
import { api, ApiError, call } from '../../api/api';
import { m } from '$lib/paraglide/messages.js';

export async function getPerson(id: string) {
	if (!personParams.safeParse({ id }).success) throw new ApiError(404, 'error_not_found');
	const person = await call(api.people({ id }).get());
	return { ...person, updatedAt: branchUpdateInput.shape.updatedAt.parse(person.updatedAt) };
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
	identityType: m.identity_type,
	identityNumber: m.identity_number,
	countryCode: m.country,
	provinceCode: m.province,
	cityCode: m.city,
	provinceName: m.province,
	cityName: m.city,
	householdRelation: m.household_relation
} satisfies Record<keyof PersonInput, () => string>;
