import { personParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { getBulletin, getHome, getPublicService, listPublicBranches, listWorship } from './service';

export const bulletinRoutes = new Elysia({ prefix: '/public' })
	.get('/branches', ({ query }) => listPublicBranches(query))
	.get('/branches/:code/bulletin', ({ params }) => getBulletin(params.code))
	.get('/branches/:code/home', ({ params }) => getHome(params.code))
	.get('/branches/:code/services', ({ params, query }) => listWorship(params.code, query))
	.get('/services/:id', ({ params }) => getPublicService(params.id), { params: personParams });
