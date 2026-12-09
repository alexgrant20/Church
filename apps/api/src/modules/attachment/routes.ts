import { personParams } from '@grii/shared';
import { Elysia, t } from 'elysia';
import { z } from 'zod';
import { actorPlugin, requireActor } from '../../http/actor-plugin';
import { deletePhoto, getPhoto, getSpeakerPhoto, setUploadedPhoto } from './service';

const photoQuery = z.object({ size: z.enum(['thumb', 'full'], 'error_invalid').default('thumb') });

function photoResponse(
	photo: Awaited<ReturnType<typeof getPhoto>>,
	visibility: 'public' | 'private'
) {
	return new Response(Bun.file(photo.path), {
		headers: {
			'Content-Type': 'image/webp',
			'X-Content-Type-Options': 'nosniff',
			'Cache-Control': visibility === 'private' ? 'private, no-cache' : 'public, max-age=3600',
			...(visibility === 'private' && { Vary: 'Cookie' }),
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
			photoResponse(await getPhoto(actor, params.id, query.size), 'private'),
		{
			params: personParams,
			query: photoQuery
		}
	);

export const publicPhotoRoutes = new Elysia({ name: 'public-photo', prefix: '/public' }).get(
	'/speakers/:personId/photo',
	async ({ params, query }) =>
		photoResponse(await getSpeakerPhoto(params.personId, query.size), 'public'),
	{
		params: z.object({ personId: personParams.shape.id }),
		query: photoQuery
	}
);
