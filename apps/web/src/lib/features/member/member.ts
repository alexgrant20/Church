import { api, call } from '$lib/api/api';

export const getMyHousehold = () => call(api.me.household.get());
export const getMyPerson = (id: string) => call(api.me.people({ id }).get());

export type HouseholdPerson = Awaited<ReturnType<typeof getMyHousehold>>['people'][number];
export type MyPerson = Awaited<ReturnType<typeof getMyPerson>>;
