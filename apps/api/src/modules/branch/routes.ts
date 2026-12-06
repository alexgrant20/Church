import { branchInput, branchListQuery, branchParams, branchUpdateInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor } from '../../http/actor-plugin';
import { createBranch, listBranches, updateBranch } from './service';

export const branchRoutes = new Elysia({ prefix: '/branches' })
	.use(actorPlugin)
	.resolve(requireActor)
	.get('/', ({ actor, query }) => listBranches(actor, query), { query: branchListQuery })
	.post('/', ({ actor, body }) => createBranch(actor, body), { body: branchInput })
	.patch('/:id', ({ actor, params, body }) => updateBranch(actor, params.id, body), {
		params: branchParams,
		body: branchUpdateInput
	});
