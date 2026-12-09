import { announcementInput, announcementPatch, branchParams } from '@grii/shared';
import { Elysia } from 'elysia';
import { actorPlugin, requireActor, requireStaff } from '../../http/actor-plugin';
import {
	createAnnouncement,
	editAnnouncement,
	listAnnouncements,
	removeAnnouncement
} from './service';

export const announcementRoutes = new Elysia({ name: 'announcement' })
	.use(actorPlugin)
	.resolve(requireActor)
	.resolve(requireStaff)
	.get(
		'/branches/:id/announcements',
		({ actor, params, query }) => listAnnouncements(actor, params.id, query),
		{ params: branchParams }
	)
	.post(
		'/branches/:id/announcements',
		({ actor, params, body }) => createAnnouncement(actor, params.id, body),
		{ params: branchParams, body: announcementInput }
	)
	.patch(
		'/announcements/:id',
		({ actor, params, body }) => editAnnouncement(actor, params.id, body),
		{ params: branchParams, body: announcementPatch }
	)
	.delete('/announcements/:id', ({ actor, params }) => removeAnnouncement(actor, params.id), {
		params: branchParams
	});
