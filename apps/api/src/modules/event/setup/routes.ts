import { branchParams, eventUuid } from '@grii/shared';
import { Elysia } from 'elysia';
import { z } from 'zod';
import { actorPlugin, requireActor, requireStaff } from '../../../http/actor-plugin';
import {
	createEvent,
	getEventForStaff,
	listBranchEvents,
	publishEvent,
	removeEvent,
	unpublishEvent,
	updateEvent
} from './event-service';

export const eventRoutes = new Elysia({ name: 'events', prefix: '/events' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get('/', ({ actor, query }) => listBranchEvents(actor, query.branchId, query), {
		query: z.object({
			branchId: eventUuid,
			limit: z.string().optional(),
			cursor: z.string().optional()
		})
	})
	.post('/', ({ actor, body }) => createEvent(actor, body))
	.get('/:id', ({ actor, params }) => getEventForStaff(actor, params.id), { params: branchParams })
	.patch('/:id', ({ actor, params, body }) => updateEvent(actor, params.id, body), {
		params: branchParams
	})
	.delete('/:id', ({ actor, params }) => removeEvent(actor, params.id), { params: branchParams })
	.post('/:id/publish', ({ actor, params }) => publishEvent(actor, params.id), {
		params: branchParams
	})
	.post('/:id/unpublish', ({ actor, params }) => unpublishEvent(actor, params.id), {
		params: branchParams
	});
