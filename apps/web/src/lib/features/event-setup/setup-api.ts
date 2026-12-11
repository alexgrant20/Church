import { api, call } from '$lib/api/api';

export function eventApi(id: string) {
	return api.events({ id });
}

export function staffEvent(id: string) {
	return call(eventApi(id).get());
}

export type StaffEvent = Awaited<ReturnType<typeof staffEvent>>;

export function listEvents(branchId: string, cursor: string | null) {
	return call(api.events.get({ query: { branchId, cursor: cursor ?? undefined } }));
}
