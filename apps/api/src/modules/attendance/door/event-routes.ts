import { branchParams, eventCheckInInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireUsher } from '../../../http/actor-plugin';
import { checkInEventPeople } from './event-check-in-service';
import { doorEventPeople, doorEventSession, doorEventSessions, doorTicket } from './event-service';

export const eventDoorRoutes = new Elysia({ name: 'event-door', prefix: '/door' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireUsher)
	.onBeforeHandle(({ set }) => {
		set.headers['Cache-Control'] = 'private, no-store';
	})
	.get('/event-sessions', ({ actor, query }) => doorEventSessions(actor, query))
	.get('/event-sessions/:id', ({ actor, params }) => doorEventSession(actor, params.id), {
		params: branchParams
	})
	.get('/tickets/:code', ({ actor, params, query }) => doorTicket(actor, params.code, query))
	.get(
		'/event-sessions/:id/people',
		({ actor, params, query }) => doorEventPeople(actor, params.id, query),
		{
			params: branchParams
		}
	)
	.post('/event-check-ins', ({ actor, body }) => checkInEventPeople(actor, body), {
		body: eventCheckInInput
	})
	.delete('/event-check-ins', ({ actor, body }) => checkInEventPeople(actor, body, true), {
		body: eventCheckInInput
	});
