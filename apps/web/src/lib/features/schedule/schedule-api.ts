import { api, call } from '$lib/api/api';
import type { rangeQuery } from '@grii/shared';
import type { z } from 'zod';

export type PlanningRange = z.input<typeof rangeQuery>;

export function loadGrid(id: string, query: PlanningRange) {
	return call(api.branches({ id }).services.get({ query }));
}

export function loadTemplates(id: string, cursor: string | null) {
	return call(
		api
			.branches({ id })
			['service-templates'].get({ query: { limit: 50, cursor: cursor ?? undefined } })
	);
}

export type GridService = Awaited<ReturnType<typeof loadGrid>>['items'][number];
export type ServiceTemplate = Awaited<ReturnType<typeof loadTemplates>>['items'][number];
