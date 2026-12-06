import { grantRoleInput, staffListQuery, staffRoleParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor } from '../../http/actor-plugin';
import { grantRole, listStaff, removeRole } from './service';

export const staffRoutes = new Elysia({ prefix: '/staff' })
	.use(actorPlugin)
	.resolve(requireActor)
	.get('/', ({ actor, query }) => listStaff(actor, query.cursor, query.limit), {
		query: staffListQuery
	})
	.post('/', ({ actor, body }) => grantRole(actor, body), { body: grantRoleInput })
	.delete('/roles/:id', ({ actor, params }) => removeRole(actor, params.id), {
		params: staffRoleParams
	});
