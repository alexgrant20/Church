import { api, call } from '$lib/api/api';

export const getMyHousehold = (cursor?: string) =>
	call(api.me.household.get({ query: { cursor } }));
export const getMyPerson = (id: string) => call(api.me.people({ id }).get());

export type HouseholdPerson = Awaited<ReturnType<typeof getMyHousehold>>['people'][number];
export type MyPerson = Awaited<ReturnType<typeof getMyPerson>>;
