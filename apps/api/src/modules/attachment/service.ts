import { ageOn } from '@grii/shared';
import { inTransaction, type Tx } from '../../db/client';
import { NotFoundError, ValidationError } from '../../errors';
import { diffChanges } from '../audit/diff';
import { recordAudit } from '../audit/record';
import { canEditPerson, todayIn } from '../member/access';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';
import { maxPhotoBytes, processPhoto } from './process';
import {
	insertPhoto,
	photoOwners,
	photoSubject,
	publishedSpeakerPhotos,
	readablePhotoOwners,
	removeLiveAttachment,
	type PhotoSubject
} from './repository';
import { photoPath, removePhotoFiles, writePhotoFiles } from './store';

export type PhotoSize = 'thumb' | 'full';

export function personPhotoUrl(id: string) {
	return '/api/people/' + id + '/photo?size=thumb';
}

export async function peopleWithPhotos(ids: string[]) {
	return new Set((await photoOwners([...new Set(ids)])).map(({ id }) => id));
}

export async function peopleWithReadablePhotos(actor: Actor, ids: string[]) {
	if (!ids.length) return new Set<string>();
	return new Set((await readablePhotoOwners(actor, [...new Set(ids)])).map(({ id }) => id));
}

export async function setUploadedPhoto(actor: Actor, personId: string, file: File) {
	if (file.size > maxPhotoBytes) {
		await editableSubject(actor, personId);
		throw new ValidationError({ photo: 'error_photo_too_large' });
	}
	return setPhoto(actor, personId, new Uint8Array(await file.arrayBuffer()));
}

export async function setPhoto(actor: Actor, personId: string, bytes: Uint8Array) {
	await editableSubject(actor, personId);
	const { full, thumb, width, height } = await processPhoto(bytes);
	const keys = await writePhotoFiles(full, thumb);
	try {
		await inTransaction(async (tx) => {
			const subject = await editableSubject(actor, personId, tx);
			await removeLiveAttachment(tx, 'person_photo', personId);
			await insertPhoto(tx, {
				...keys,
				ownerId: personId,
				uploadedByPersonId: actor.personId,
				bytes: full.byteLength,
				width,
				height
			});
			await auditPhoto(tx, actor, subject, 'photo_set', { photo: { changed: true } });
		});
	} catch (error) {
		await removePhotoFiles(keys.fileKey, keys.thumbKey);
		throw error;
	}
	return { photoUrl: personPhotoUrl(personId) };
}

export async function deletePhoto(actor: Actor, personId: string) {
	return inTransaction(async (tx) => {
		const subject = await editableSubject(actor, personId, tx);
		if (await removeLiveAttachment(tx, 'person_photo', personId)) {
			await auditPhoto(
				tx,
				actor,
				subject,
				'photo_removed',
				diffChanges({ photo: true }, { photo: false })
			);
		}
		return { ok: true };
	});
}

export async function getPhoto(actor: Actor, personId: string, size: PhotoSize) {
	const subject = await photoSubject(actor, personId, 'read');
	if (!subject?.photo) throw new NotFoundError();
	return storedPhoto(subject.photo, size);
}

export async function getSpeakerPhoto(serviceId: string, size: PhotoSize) {
	const [row] = await publishedSpeakerPhotos([serviceId]).limit(1);
	if (!row || !isAdultSpeaker(row, new Date())) throw new NotFoundError();
	return storedPhoto(row, size);
}

export async function servicesWithPublicSpeakerPhotos(ids: string[], now: Date) {
	if (!ids.length) return new Set<string>();
	const rows = await publishedSpeakerPhotos([...new Set(ids)]);
	return new Set(rows.filter((row) => isAdultSpeaker(row, now)).map(({ serviceId }) => serviceId));
}

function isAdultSpeaker(person: { birthDate: string; timezone: string }, now: Date) {
	return ageOn(person.birthDate, todayIn(person.timezone, now)) >= 17;
}

export function storedPhoto(
	row: { id: string; fileKey: string; thumbKey: string },
	size: PhotoSize
) {
	return { id: row.id, path: photoPath(size === 'full' ? row.fileKey : row.thumbKey) };
}

async function editableSubject(actor: Actor, id: string, tx?: Tx) {
	const person = await photoSubject(actor, id, 'write', tx);
	if (!person || !canWritePhoto(actor, person)) throw new NotFoundError();
	return person;
}

function canWritePhoto(actor: Actor, person: PhotoSubject) {
	const scope = getAccessibleBranchIds(actor);
	if (actor.personId === person.id || scope === 'all' || scope.includes(person.homeBranchId))
		return true;
	const { householdId, editorBirthDate, editorTimezone } = person;
	return (
		!!householdId &&
		!!editorBirthDate &&
		!!editorTimezone &&
		canEditPerson(
			{ personId: actor.personId, householdId, birthDate: editorBirthDate },
			{ id: person.id, householdId, birthDate: person.birthDate },
			todayIn(editorTimezone)
		)
	);
}

function auditPhoto(tx: Tx, actor: Actor, person: PhotoSubject, action: string, diff: object) {
	return recordAudit(tx, {
		actorPersonId: actor.personId,
		action: 'person.' + action,
		entityType: 'person',
		entityId: person.id,
		branchId: person.homeBranchId,
		diff
	});
}
