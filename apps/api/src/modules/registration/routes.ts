import { approveInput, branchParams, declineInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { getLink, rotateLink } from './link/service';
import { approveRegistration, declineRegistration } from './review/decide-service';
import { countPending, getRegistration, listRegistrations } from './review/service';

export const registrationRoutes = new Elysia()
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get('/branches/:id/registration-link', ({ actor, params }) => getLink(actor, params.id), {
		params: branchParams
	})
	.post('/branches/:id/registration-link', ({ actor, params }) => rotateLink(actor, params.id), {
		params: branchParams
	})
	.get('/registrations', ({ actor, query }) => listRegistrations(actor, query))
	.get('/registrations/pending-count', ({ actor, query }) => countPending(actor, query))
	.get('/registrations/:id', ({ actor, params }) => getRegistration(actor, params.id))
	.post(
		'/registrations/:id/approve',
		({ actor, params, body }) => approveRegistration(actor, params.id, body),
		{ body: approveInput }
	)
	.post(
		'/registrations/:id/decline',
		async ({ actor, params, body }) => {
			await declineRegistration(actor, params.id, body);
			return {};
		},
		{ body: declineInput }
	);
