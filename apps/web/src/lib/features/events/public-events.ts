import { api, call } from '$lib/api/api';

export const getEvents = (code: string, cursor: string | null, limit?: number) =>
	call(
		api.public.branches({ code }).events.get({
			query: { cursor: cursor ?? undefined, limit }
		}),
		true
	);

export const getEvent = (id: string) => call(api.public.events({ id }).get(), true);
