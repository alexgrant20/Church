import { branchParams, rangeQuery, serviceInput, servicePatch, templateInput } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import {
	createTemplate,
	deleteTemplate,
	editTemplate,
	getTemplates,
	templateListQuery
} from './template/service';

import { editSermon, getSermon, myServices, myServicesQuery, sermonPatch } from './sermon/service';
import { publishInput, publishServices } from './service/publish';
import { createService, deleteService, editService, gridServices } from './service/service';

import { searchSpeakers, speakerQuery } from './speaker/service';

export const scheduleRoutes = new Elysia({ name: 'schedule' })
	.use(actorPlugin)
	.resolve(requireActor)
	.get('/me/services', ({ actor, query }) => myServices(actor, query), { query: myServicesQuery })
	.get('/services/:id/sermon', ({ actor, params }) => getSermon(actor, params.id), {
		params: branchParams
	})
	.patch('/services/:id/sermon', ({ actor, params, body }) => editSermon(actor, params.id, body), {
		params: branchParams,
		body: sermonPatch
	})
	.resolve(requireStaff)
	.get('/speakers', ({ actor, query }) => searchSpeakers(actor, query), { query: speakerQuery })
	.get(
		'/branches/:id/service-templates',
		({ actor, params, query }) => getTemplates(actor, params.id, query),
		{
			params: branchParams,
			query: templateListQuery
		}
	)
	.post(
		'/branches/:id/service-templates',
		({ actor, params, body }) => createTemplate(actor, params.id, body),
		{ params: branchParams, body: templateInput }
	)
	.patch(
		'/service-templates/:id',
		({ actor, params, body }) => editTemplate(actor, params.id, body),
		{ params: branchParams, body: templateInput }
	)
	.delete('/service-templates/:id', ({ actor, params }) => deleteTemplate(actor, params.id), {
		params: branchParams
	})
	.get(
		'/branches/:id/services',
		({ actor, params, query }) => gridServices(actor, params.id, query),
		{ params: branchParams, query: rangeQuery }
	)
	.post(
		'/branches/:id/services',
		({ actor, params, body }) => createService(actor, params.id, body),
		{ params: branchParams, body: serviceInput }
	)
	.post(
		'/branches/:id/services/publish',
		({ actor, params, body }) => publishServices(actor, params.id, body),
		{ params: branchParams, body: publishInput }
	)
	.patch('/services/:id', ({ actor, params, body }) => editService(actor, params.id, body), {
		params: branchParams,
		body: servicePatch
	})
	.delete('/services/:id', ({ actor, params }) => deleteService(actor, params.id), {
		params: branchParams
	});
