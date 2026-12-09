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
const livePhoto = and(eq(attachments.ownerType, 'person_photo'), isNull(attachments.deletedAt));
const photoFiles = {
	id: attachments.id,
	fileKey: attachments.fileKey,
	thumbKey: attachments.thumbKey
};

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
		.leftJoin(households, and(eq(households.id, people.householdId), isNull(households.deletedAt)))
		.leftJoin(
			editor,
			and(
				eq(editor.id, actor.personId),
				eq(editor.householdId, households.id),
				isNull(editor.deletedAt)
			)
		)
		.leftJoin(editorBranch, eq(editorBranch.id, editor.homeBranchId))
		.leftJoin(
			attachments,
			access === 'read' ? and(livePhoto, eq(people.id, attachments.ownerId)) : sql`false`
		)
		.where(
			and(
				eq(people.id, id),
				isNull(people.deletedAt),
				ids === 'all'
					? undefined
					: or(
							eq(people.id, actor.personId),
							isNotNull(editor.id),
							inArray(people.homeBranchId, ids)
						)
			)
		);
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

export async function removeLivePhoto(tx: Tx, personId: string) {
	const [row] = await tx
		.update(attachments)
		.set({ deletedAt: new Date() })
		.where(and(livePhoto, eq(attachments.ownerId, personId)))
		.returning({ id: attachments.id });
	return row;
}

export function insertPhoto(
	tx: Tx,
	fields: Omit<typeof attachments.$inferInsert, 'ownerType' | 'mime'>
) {
	return tx
		.insert(attachments)
		.values({ ...fields, ownerType: 'person_photo', mime: 'image/webp' });
}

const homeBranch = alias(branches, 'speaker_home');
const servingBranch = alias(branches, 'speaker_serving');

export function publishedSpeakerPhotos(ids: string[]) {
	return db
		.selectDistinct({
			...photoFiles,
			ownerId: attachments.ownerId,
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
				inArray(attachments.ownerId, ids),
				or(isNull(roleAssignments.branchId), isNotNull(servingBranch.id))
			)
		);
}
