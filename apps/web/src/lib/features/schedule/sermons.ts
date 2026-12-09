import { branchParams } from '@grii/shared';
import { api, ApiError, call } from '$lib/api/api';

export function loadMyServices(when: 'upcoming' | 'past', cursor: string | null) {
	return call(api.me.services.get({ query: { when, cursor: cursor ?? undefined, limit: 50 } }));
}

export async function getSermon(id: string) {
	if (!branchParams.safeParse({ id }).success) throw new ApiError(404, 'error_not_found');
	return call(api.services({ id }).sermon.get());
}

export type MyService = Awaited<ReturnType<typeof loadMyServices>>['items'][number];
export type Sermon = Awaited<ReturnType<typeof getSermon>>;
