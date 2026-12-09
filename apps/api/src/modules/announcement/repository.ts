import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '../../db/client';
import { announcementBranches, announcements, branches } from '../../db/schema';
import type { Actor } from '../scope/actor';
import { getAccessibleBranchIds } from '../scope/scope';

export type Announcement = typeof announcements.$inferSelect;
type NewAnnouncement = typeof announcements.$inferInsert;

function scope(actor: Actor) {
	const ids = getAccessibleBranchIds(actor);
	return ids === 'all' ? undefined : ids.length ? inArray(branches.id, ids) : sql`false`;
}

export async function ownedBranch(actor: Actor, id: string, conn: Tx | typeof db = db) {
	const [row] = await conn
		.select({ id: branches.id })
		.from(branches)
		.where(and(eq(branches.id, id), isNull(branches.deletedAt), scope(actor)));
	return row;
}

export function listRows(actor: Actor, branchId: string, limit: number, cursor?: [string, string]) {
	const page =
		cursor &&
		sql`(${announcements.showUntil} < ${cursor[0]} or (${announcements.showUntil} = ${cursor[0]} and ${announcements.id} > ${cursor[1]}))`;
	return db
		.select({
			id: announcements.id,
			title: announcements.title,
			body: announcements.body,
			eventDate: announcements.eventDate,
			linkUrl: announcements.linkUrl,
			showFrom: announcements.showFrom,
			showUntil: announcements.showUntil,
			updatedAt: announcements.updatedAt
		})
		.from(announcements)
		.innerJoin(branches, eq(branches.id, announcements.branchId))
		.where(
			and(
				eq(branches.id, branchId),
				isNull(branches.deletedAt),
				scope(actor),
				isNull(announcements.deletedAt),
				page
			)
		)
		.orderBy(desc(announcements.showUntil), asc(announcements.id))
		.limit(limit + 1);
}

export function shares(ids: string[], conn: Tx | typeof db = db) {
	return conn
		.select({
			announcementId: announcementBranches.announcementId,
			id: branches.id,
			name: branches.name
		})
		.from(announcementBranches)
		.innerJoin(branches, eq(branches.id, announcementBranches.branchId))
		.where(
			and(
				inArray(announcementBranches.announcementId, ids),
				isNull(announcementBranches.deletedAt),
				isNull(branches.deletedAt)
			)
		)
		.orderBy(asc(branches.name), asc(branches.id));
}

export async function lockAnnouncement(tx: Tx, actor: Actor, id: string) {
	const [row] = await tx
		.select({ announcement: announcements })
		.from(announcements)
		.innerJoin(branches, eq(branches.id, announcements.branchId))
		.where(
			and(
				eq(announcements.id, id),
				isNull(announcements.deletedAt),
				isNull(branches.deletedAt),
				scope(actor)
			)
		)
		.for('update', { of: announcements });
	return row?.announcement;
}

export function liveBranches(tx: Tx, ids: string[]) {
	return tx
		.select({ id: branches.id })
		.from(branches)
		.where(and(inArray(branches.id, ids), isNull(branches.deletedAt)))
		.for('share');
}

export async function insertAnnouncement(tx: Tx, fields: NewAnnouncement) {
	const [row] = await tx.insert(announcements).values(fields).returning();
	return row;
}

export async function saveAnnouncement(
	tx: Tx,
	before: Announcement,
	fields: Partial<Announcement>
) {
	const [row] = await tx
		.update(announcements)
		.set({
			updatedAt: sql`greatest(clock_timestamp(), ${announcements.updatedAt} + interval '1 millisecond')`,
			...fields
		})
		.where(and(eq(announcements.id, before.id), eq(announcements.branchId, before.branchId)))
		.returning();
	return row;
}

export async function replaceShares(tx: Tx, id: string, before: string[], after: string[]) {
	const removed = before.filter((branchId) => !after.includes(branchId));
	const added = after.filter((branchId) => !before.includes(branchId));
	if (removed.length)
		await tx
			.update(announcementBranches)
			.set({ deletedAt: new Date() })
			.where(
				and(
					eq(announcementBranches.announcementId, id),
					inArray(announcementBranches.branchId, removed)
				)
			);
	if (added.length)
		await tx
			.insert(announcementBranches)
			.values(added.map((branchId) => ({ announcementId: id, branchId })))
			.onConflictDoUpdate({
				target: [announcementBranches.announcementId, announcementBranches.branchId],
				set: { deletedAt: null }
			});
}
