import { api, call } from '$lib/api/api';

export const getHome = (code: string) => call(api.public.branches({ code }).home.get());
export const getBulletin = (code: string) => call(api.public.branches({ code }).bulletin.get());
export const getService = (id: string) => call(api.public.services({ id }).get());
export const getBranches = (search: string, cursor: string | null) =>
	call(api.public.branches.get({ query: { search, cursor: cursor ?? undefined } }));
export const getServices = (code: string, when: 'upcoming' | 'past', cursor: string | null) =>
	call(
		api.public.branches({ code }).services.get({ query: { when, cursor: cursor ?? undefined } })
	);
