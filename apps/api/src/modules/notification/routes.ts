import { notificationListQuery, notificationsReadInput, personParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor } from '../../http/actor-plugin';
import { requestLocale } from '../../http/request-locale';
import { listNotifications } from './list-service';
import { readNotification, readNotificationsUpTo, unreadCount } from './service';

export const notificationRoutes = new Elysia({ prefix: '/me/notifications' })
	.use(actorPlugin)
	.resolve(requireActor)
	.onBeforeHandle(({ set }) => {
		set.headers['Cache-Control'] = 'private, no-store';
	})
	.get(
		'/',
		({ actor, query, request }) => listNotifications(actor, query, requestLocale(request)),
		{
			query: notificationListQuery
		}
	)
	.get('/unread', ({ actor }) => unreadCount(actor))
	.post('/read', ({ actor, body }) => readNotificationsUpTo(actor, body.upTo), {
		body: notificationsReadInput
	})
	.post('/:id/read', ({ actor, params }) => readNotification(actor, params.id), {
		params: personParams
	});
