import {
	historyQuery,
	householdInput,
	peopleListParams,
	personInput,
	personParams,
	personUpdateInput
} from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { addPerson, createHousehold } from './household/household-service';
import { removeHousehold, removePerson } from './household/removal-service';
import { getPerson, listPeople, personHistory, updatePerson } from './service';

export const personRoutes = new Elysia()
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get('/people', ({ actor, query }) => listPeople(actor, query), { query: peopleListParams })
	.get('/people/:id', ({ actor, params }) => getPerson(actor, params.id), { params: personParams })
	.get(
		'/people/:id/history',
		({ actor, params, query }) => personHistory(actor, params.id, query.cursor),
		{
			params: personParams,
			query: historyQuery
		}
	)
	.patch('/people/:id', ({ actor, params, body }) => updatePerson(actor, params.id, body), {
		params: personParams,
		body: personUpdateInput
	})
	.delete('/people/:id', ({ actor, params }) => removePerson(actor, params.id), {
		params: personParams
	})
	.post('/households', ({ actor, body }) => createHousehold(actor, body), { body: householdInput })
	.post('/households/:id/people', ({ actor, params, body }) => addPerson(actor, params.id, body), {
		params: personParams,
		body: personInput
	})
	.delete('/households/:id', ({ actor, params }) => removeHousehold(actor, params.id), {
		params: personParams
	});
