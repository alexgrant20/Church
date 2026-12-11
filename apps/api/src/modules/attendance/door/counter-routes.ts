import { branchParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireUsher } from '../../../http/actor-plugin';
import { counterEvent, counterEvents } from '../../event/booking/counter-access';
import { searchCounterRegister } from './register-service';

export const counterEventRoutes = new Elysia({
	name: 'counter-events',
	prefix: '/door/counter-events'
})
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireUsher)
	.onBeforeHandle(({ set }) => {
		set.headers['Cache-Control'] = 'private, no-store';
	})
	.get('/', ({ actor, query }) => counterEvents(actor, query))
	.get('/:id', ({ actor, params }) => counterEvent(actor, params.id), { params: branchParams })
	.get(
		'/:id/people',
		({ actor, params, query }) => searchCounterRegister(actor, params.id, query),
		{
			params: branchParams
		}
	);
