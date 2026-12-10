import { grantRoleInput, staffListQuery, staffRoleParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { grantRole, listStaff, removeRole } from './service';
import { listUshers, ushersQuery } from './ushers';

export const staffRoutes = new Elysia({ prefix: '/staff' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get('/', ({ actor, query }) => listStaff(actor, query.cursor, query.limit), {
		query: staffListQuery
	})
	.post('/', ({ actor, body }) => grantRole(actor, body), { body: grantRoleInput })
	.delete('/roles/:id', ({ actor, params }) => removeRole(actor, params.id), {
		params: staffRoleParams
	});

export const usherStaffRoutes = new Elysia({ name: 'usher-staff' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get(
		'/ushers',
		({ actor, query }) => listUshers(actor, query.branchId, query.cursor, query.limit),
		{
			query: ushersQuery
		}
	);
