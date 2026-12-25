import { and, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, type Tx } from '../../db/client';
import {
	attachments,
	branches,
	households,
	people,
	roleAssignments,
	services
} from '../../db/schema';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds, getReadableBranchIds } from '../scope/scope';

const editor = alias(people, 'photo_editor');
const editorBranch = alias(branches, 'photo_editor_branch');
export const liveAttachment = (ownerType: typeof attachments.$inferInsert.ownerType) =>
	and(eq(attachments.ownerType, ownerType), isNull(attachments.deletedAt));
const livePhoto = liveAttachment('person_photo');
export const photoFiles = {
	id: attachments.id,
	fileKey: attachments.fileKey,
	thumbKey: attachments.thumbKey
};

function liveHousehold() {
	return and(eq(households.id, people.householdId), isNull(households.deletedAt));
}

function householdEditor(actor: Actor) {
	return and(
		eq(editor.id, actor.personId),
		eq(editor.householdId, households.id),
		isNull(editor.deletedAt)
	);
}

function photoScope(actor: Actor, ids: 'all' | string[]) {
	if (ids === 'all') return undefined;
	return or(eq(people.id, actor.personId), isNotNull(editor.id), inArray(people.homeBranchId, ids));
}

export async function photoSubject(actor: Actor, id: string, access: 'read' | 'write', tx?: Tx) {
	const ids = access === 'write' ? getAccessibleBranchIds(actor) : getReadableBranchIds(actor);
	const query = (tx ?? db)
		.select({
			id: people.id,
			homeBranchId: people.homeBranchId,
			birthDate: people.birthDate,
			householdId: households.id,
			editorBirthDate: editor.birthDate,
			editorTimezone: editorBranch.timezone,
			photo: photoFiles
		})
		.from(people)
		.innerJoin(branches, and(eq(branches.id, people.homeBranchId), isNull(branches.deletedAt)))
		.leftJoin(households, liveHousehold())
		.leftJoin(editor, householdEditor(actor))
		.leftJoin(editorBranch, eq(editorBranch.id, editor.homeBranchId))
		.leftJoin(
			attachments,
			access === 'read' ? and(livePhoto, eq(people.id, attachments.ownerId)) : sql`false`
		)
		.where(and(eq(people.id, id), isNull(people.deletedAt), photoScope(actor, ids)));
	// The person row serializes replacements even when there is no existing attachment to lock.
	const [row] = await (tx ? query.for('no key update', { of: people }) : query);
	return row;
}

export type PhotoSubject = NonNullable<Awaited<ReturnType<typeof photoSubject>>>;

export function photoOwners(ids: string[]) {
	return db
		.select({ id: attachments.ownerId })
		.from(attachments)
		.where(and(livePhoto, inArray(attachments.ownerId, ids)));
}

export function readablePhotoOwners(actor: Actor, ids: string[]) {
	return db
		.select({ id: people.id })
		.from(people)
		.innerJoin(branches, and(eq(branches.id, people.homeBranchId), isNull(branches.deletedAt)))
		.innerJoin(attachments, and(livePhoto, eq(attachments.ownerId, people.id)))
		.leftJoin(households, liveHousehold())
		.leftJoin(editor, householdEditor(actor))
		.where(
			and(
				inArray(people.id, ids),
				isNull(people.deletedAt),
				photoScope(actor, getReadableBranchIds(actor))
			)
		);
}

export async function removeLiveAttachment(
	tx: Tx,
	ownerType: typeof attachments.$inferInsert.ownerType,
	ownerId: string
) {
	const [row] = await tx
		.update(attachments)
		.set({ deletedAt: new Date() })
		.where(and(liveAttachment(ownerType), eq(attachments.ownerId, ownerId)))
		.returning({ id: attachments.id });
	return row;
}

export async function findLiveAttachment(
	ownerType: typeof attachments.$inferInsert.ownerType,
	ownerId: string
) {
	const [row] = await db
		.select(photoFiles)
		.from(attachments)
		.where(and(liveAttachment(ownerType), eq(attachments.ownerId, ownerId)));
	return row;
}

export async function insertImageAttachment(
	tx: Tx,
	fields: Omit<typeof attachments.$inferInsert, 'mime'>
) {
	const [row] = await tx
		.insert(attachments)
		.values({ ...fields, mime: 'image/webp' })
		.returning({ id: attachments.id });
	return row;
}

export function insertPhoto(
	tx: Tx,
	fields: Omit<typeof attachments.$inferInsert, 'ownerType' | 'mime'>
) {
	return insertImageAttachment(tx, { ...fields, ownerType: 'person_photo' });
}

const homeBranch = alias(branches, 'speaker_home');
const servingBranch = alias(branches, 'speaker_serving');

export function publishedSpeakerPhotos(serviceIds: string[]) {
	return db
		.selectDistinct({
			...photoFiles,
			serviceId: services.id,
			birthDate: people.birthDate,
			timezone: homeBranch.timezone
		})
		.from(attachments)
		.innerJoin(people, and(eq(people.id, attachments.ownerId), isNull(people.deletedAt)))
		.innerJoin(
			homeBranch,
			and(eq(homeBranch.id, people.homeBranchId), isNull(homeBranch.deletedAt))
		)
		.innerJoin(
			roleAssignments,
			and(eq(roleAssignments.personId, people.id), isNull(roleAssignments.deletedAt))
		)
		.leftJoin(
			servingBranch,
			and(eq(servingBranch.id, roleAssignments.branchId), isNull(servingBranch.deletedAt))
		)
		.innerJoin(
			services,
			and(
				eq(services.speakerPersonId, people.id),
				eq(services.status, 'published'),
				isNull(services.deletedAt)
			)
		)
		.innerJoin(branches, and(eq(branches.id, services.branchId), isNull(branches.deletedAt)))
		.where(
			and(
				livePhoto,
				inArray(services.id, serviceIds),
				or(isNull(roleAssignments.branchId), isNotNull(servingBranch.id))
			)
		);
}
