import { api, call } from '$lib/api/api';

export const getMyHousehold = () => call(api.me.household.get());
export const getMyPerson = (id: string) => call(api.me.people({ id }).get());

export type HouseholdPerson = Awaited<ReturnType<typeof getMyHousehold>>['people'][number];
export type MyPerson = Awaited<ReturnType<typeof getMyPerson>>;

export function ageFrom(birthDate: string, today = new Date()) {
	const [year, month, day] = birthDate.split('-').map(Number);
	const birthdayPassed =
		today.getMonth() + 1 > month || (today.getMonth() + 1 === month && today.getDate() >= day);
	return today.getFullYear() - year - (birthdayPassed ? 0 : 1);
}
