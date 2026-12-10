import { inTransaction } from '../../db/client';
import { NotFoundError, ValidationError } from '../../errors';
import { diffChanges } from '../audit/diff';
import { auditEvent, lockWritableEvent, writableEvent } from '../event/setup/event-service';
import type { Actor } from '../scope/actor';
import { getReadableBranchIds } from '../scope/scope';
import { eventCover } from './cover-repository';
import { maxPhotoBytes, processCover } from './process';
import { insertImageAttachment, removeLiveAttachment } from './repository';
import { storedPhoto, type PhotoSize } from './service';
import { removePhotoFiles, writePhotoFiles } from './store';

export async function setEventCover(actor: Actor, eventId: string, file: File) {
	await writableEvent(actor, eventId);
	if (file.size > maxPhotoBytes) throw new ValidationError({ photo: 'error_photo_too_large' });
	const { full, thumb, width, height } = await processCover(
		new Uint8Array(await file.arrayBuffer())
	);
	const keys = await writePhotoFiles(full, thumb);
	try {
		await inTransaction(async (tx) => {
			const event = await lockWritableEvent(tx, actor, eventId);
			const before = await removeLiveAttachment(tx, 'event_cover', eventId);
			const after = await insertImageAttachment(tx, {
				...keys,
				ownerType: 'event_cover',
				ownerId: eventId,
				uploadedByPersonId: actor.personId,
				bytes: full.byteLength,
				width,
				height
			});
			await auditEvent(
				tx,
				actor,
				event,
				'updated',
				diffChanges({ cover: before?.id ?? null }, { cover: after.id })
			);
		});
	} catch (error) {
		await removePhotoFiles(keys.fileKey, keys.thumbKey);
		throw error;
	}
	return { coverUrl: '/api/events/' + eventId + '/cover?size=thumb' };
}

export function deleteEventCover(actor: Actor, eventId: string) {
	return inTransaction(async (tx) => {
		const event = await lockWritableEvent(tx, actor, eventId);
		const before = await removeLiveAttachment(tx, 'event_cover', eventId);
		if (before)
			await auditEvent(
				tx,
				actor,
				event,
				'updated',
				diffChanges({ cover: before.id }, { cover: null })
			);
		return { ok: true };
	});
}

export async function getEventCover(eventId: string, size: PhotoSize, actor?: Actor) {
	const cover = await eventCover(eventId, actor ? getReadableBranchIds(actor) : 'published');
	if (!cover) throw new NotFoundError();
	return storedPhoto(cover, size);
}
