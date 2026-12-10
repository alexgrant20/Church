import { branchParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { eventCacheControl } from '../../../http/cache';
import { getPublicEvent, listPublicBranchEvents } from './public-service';

export const publicEventRoutes = new Elysia({ name: 'public-events', prefix: '/public' })
	.get('/branches/:code/events', async ({ params, query, set }) => {
		const page = await listPublicBranchEvents(params.code, query);
		set.headers['Cache-Control'] = eventCacheControl;
		return page;
	})
	.get(
		'/events/:id',
		async ({ params, set }) => {
			const detail = await getPublicEvent(params.id);
			set.headers['Cache-Control'] = eventCacheControl;
			return detail;
		},
		{ params: branchParams }
	);
