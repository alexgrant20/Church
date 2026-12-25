import { personParams } from '@grii/shared';
import { Elysia, t } from 'elysia';
import { z } from 'zod';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import { eventCacheControl } from '../../http/cache';
import { deleteEventCover, getEventCover, setEventCover } from './cover-service';
import { deleteReceipt, getReceipt, setReceipt } from './receipt-service';
import { deletePhoto, getPhoto, getSpeakerPhoto, setUploadedPhoto } from './service';

const photoQuery = z.object({ size: z.enum(['thumb', 'full'], 'error_invalid').default('thumb') });

function photoResponse(
	photo: Awaited<ReturnType<typeof getPhoto>>,
	cacheControl: string,
	varyCookie = false
) {
	return new Response(Bun.file(photo.path), {
		headers: {
			'Content-Type': 'image/webp',
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': cacheControl,
			...(varyCookie && { Vary: 'Cookie' }),
			ETag: '"' + photo.id + '"'
		}
	});
}

export const photoRoutes = new Elysia({ name: 'photo' })
	.use(actorPlugin)
	.resolve(requireActor)
	.put(
		'/people/:id/photo',
		({ actor, params, body }) => setUploadedPhoto(actor, params.id, body.photo),
		{
			params: personParams,
			body: t.Object({ photo: t.File() })
		}
	)
	.delete('/people/:id/photo', ({ actor, params }) => deletePhoto(actor, params.id), {
		params: personParams
	})
	.get(
		'/people/:id/photo',
		async ({ actor, params, query }) =>
			photoResponse(await getPhoto(actor, params.id, query.size), 'private, no-cache', true),
		{
			params: personParams,
			query: photoQuery
		}
	);

export const eventCoverRoutes = new Elysia({ name: 'event-cover' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.put(
		'/events/:id/cover',
		({ actor, params, body }) => setEventCover(actor, params.id, body.photo),
		{
			params: personParams,
			body: t.Object({ photo: t.File() })
		}
	)
	.delete('/events/:id/cover', ({ actor, params }) => deleteEventCover(actor, params.id), {
		params: personParams
	})
	.get(
		'/events/:id/cover',
		async ({ actor, params, query }) =>
			photoResponse(await getEventCover(params.id, query.size, actor), 'private, no-cache', true),
		{ params: personParams, query: photoQuery }
	);

export const receiptRoutes = new Elysia({ name: 'finance-receipt' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.put(
		'/finance-entries/:id/receipt',
		({ actor, params, body }) => setReceipt(actor, params.id, body.photo),
		{
			params: personParams,
			body: t.Object({ photo: t.File() })
		}
	)
	.delete('/finance-entries/:id/receipt', ({ actor, params }) => deleteReceipt(actor, params.id), {
		params: personParams
	})
	.get(
		'/finance-entries/:id/receipt',
		async ({ actor, params, query }) =>
			photoResponse(await getReceipt(actor, params.id, query.size), 'private, no-store', true),
		{ params: personParams, query: photoQuery }
	);

export const publicPhotoRoutes = new Elysia({ name: 'public-photo', prefix: '/public' })
	.get(
		'/services/:id/speaker-photo',
		async ({ params, query }) =>
			photoResponse(await getSpeakerPhoto(params.id, query.size), 'public, max-age=3600'),
		{
			params: personParams,
			query: photoQuery
		}
	)
	.get(
		'/events/:id/cover',
		async ({ params, query }) =>
			photoResponse(await getEventCover(params.id, query.size), eventCacheControl),
		{ params: personParams, query: photoQuery }
	);
