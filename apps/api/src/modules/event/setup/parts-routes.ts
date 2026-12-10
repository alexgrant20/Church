import { branchParams, eventPartKind, orderedEventPartKind } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../../http/actor-plugin';
import { addPart, removePart, reorderParts, updatePart } from './parts-service';

const params = branchParams.extend({ kind: eventPartKind });

export const eventPartsRoutes = new Elysia({ name: 'event-parts' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.post(
		'/events/:id/:kind',
		({ actor, params, body }) => addPart(actor, params.id, params.kind, body),
		{ params }
	)
	.put(
		'/events/:id/:kind/reorder',
		({ actor, params, body }) => reorderParts(actor, params.id, params.kind, body),
		{
			params: branchParams.extend({ kind: orderedEventPartKind })
		}
	)
	.patch(
		'/event-parts/:kind/:id',
		({ actor, params, body }) => updatePart(actor, params.kind, params.id, body),
		{ params }
	)
	.delete(
		'/event-parts/:kind/:id',
		({ actor, params }) => removePart(actor, params.kind, params.id),
		{ params }
	);
