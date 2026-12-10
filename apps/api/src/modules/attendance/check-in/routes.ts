import { branchParams, checkInInput, preCheckInInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { z } from 'zod';
import { actorPlugin, requireActor } from '../../../http/actor-plugin';
import { setPreCheckIn } from '../pre-check-in/service';
import {
	checkIn,
	checkInBranches,
	memberServiceCheckIn,
	myCheckInCard,
	openServicesByCode
} from './service';

export const memberCheckInRoutes = new Elysia({ name: 'member-check-in' })
	.use(actorPlugin)
	.resolve(requireActor)
	.onBeforeHandle(({ set }) => {
		set.headers['Cache-Control'] = 'private, no-store';
	})
	.get('/me/check-in', ({ actor }) => myCheckInCard(actor))
	.get('/me/check-in/services/:id', ({ actor, params }) => memberServiceCheckIn(actor, params.id), {
		params: branchParams
	})
	.get('/check-in/branches', ({ query }) => checkInBranches(query), {
		query: z.object({ q: z.string().optional(), cursor: z.string().optional() })
	})
	.get('/check-in/:branchCode/services', ({ params }) => openServicesByCode(params.branchCode))
	.post('/check-in', ({ actor, body }) => checkIn(actor, body), { body: checkInInput })
	.put(
		'/services/:id/pre-check-in',
		({ actor, params, body }) => setPreCheckIn(actor, params.id, body.personIds),
		{
			params: branchParams,
			body: preCheckInInput
		}
	);
