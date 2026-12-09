import { branchInput, branchListQuery, branchParams, branchUpdateInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { createBranch, getBranch, listBranchOptions, listBranches, updateBranch } from './service';

export const branchRoutes = new Elysia({ prefix: '/branches' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get('/', ({ actor, query }) => listBranches(actor, query), { query: branchListQuery })
	.get('/options', ({ actor, query }) => listBranchOptions(actor, query), {
		query: branchListQuery
	})
	.get('/:id', ({ actor, params }) => getBranch(actor, params.id), { params: branchParams })
	.post('/', ({ actor, body }) => createBranch(actor, body), { body: branchInput })
	.patch('/:id', ({ actor, params, body }) => updateBranch(actor, params.id, body), {
		params: branchParams,
		body: branchUpdateInput
	});
