import {
	attendancePeopleInput,
	branchParams,
	doorFamilyInput,
	doorSearchQuery,
	undoCheckInInput,
	walkInInput
} from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireUsher } from '../../../http/actor-plugin';
import {
	changeWalkIns,
	doorCheckIn,
	doorCounts,
	doorFamilyCheckIn,
	doorServices,
	searchCheckInPeople,
	undoCheckIn
} from './service';

export const doorRoutes = new Elysia({ name: 'door', prefix: '/door' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireUsher)
	.onBeforeHandle(({ set }) => {
		set.headers['Cache-Control'] = 'private, no-store';
	})
	.get('/services', ({ actor }) => doorServices(actor))
	.get('/people', ({ actor, query }) => searchCheckInPeople(actor, query), {
		query: doorSearchQuery
	})
	.post('/attendances', ({ actor, body }) => doorCheckIn(actor, body), {
		body: attendancePeopleInput
	})
	.post('/families', ({ actor, body }) => doorFamilyCheckIn(actor, body), { body: doorFamilyInput })
	.delete('/attendances', ({ actor, body }) => undoCheckIn(actor, body), { body: undoCheckInInput })
	.post(
		'/services/:id/walk-ins',
		({ actor, params, body }) => changeWalkIns(actor, { serviceId: params.id, ...body }),
		{
			params: branchParams,
			body: walkInInput
		}
	)
	.get('/services/:id/counts', ({ actor, params }) => doorCounts(actor, params.id), {
		params: branchParams
	});
