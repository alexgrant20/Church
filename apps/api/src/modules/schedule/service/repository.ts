import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { db, type Tx } from '../../../db/client';
import { branches, people, serviceBranches, services, serviceTemplates } from '../../../db/schema';
import type { Actor } from '../../scope/actor';
import { writableBranches } from '../branch-repository';

export type ServiceRow = typeof services.$inferSelect;

export async function lockService(tx: Tx, actor: Actor, id: string, allowSpeaker = false) {
	const writable = writableBranches(actor, services.branchId);
	const access =
		allowSpeaker && writable
			? or(writable, eq(services.speakerPersonId, actor.personId))
			: writable;
	const [row] = await tx
		.select({
			service: services,
			timezone: branches.timezone,
			branchName: branches.name,
			localDate: sql<string>`to_char(${services.startsAt} at time zone ${branches.timezone}, 'YYYY-MM-DD')`,
			startTime: sql<string>`to_char(${services.startsAt} at time zone ${branches.timezone}, 'HH24:MI')`,
			endTime: sql<string>`to_char(${services.endsAt} at time zone ${branches.timezone}, 'HH24:MI')`
		})
		.from(services)
		.innerJoin(branches, eq(branches.id, services.branchId))
		.where(and(eq(services.id, id), isNull(services.deletedAt), isNull(branches.deletedAt), access))
		.for('update', { of: services });
	return row;
}

export async function localTimes(
	tx: Tx,
	timezone: string,
	date: string,
	startTime: string,
	endTime: string
) {
	const [row] = await tx.execute<{ startsAt: string; endsAt: string }>(sql`
		select ((${date}::date + ${startTime}::time) at time zone ${timezone})::text as "startsAt",
			((${date}::date + ${endTime}::time) at time zone ${timezone})::text as "endsAt"
	`);
	return { startsAt: new Date(row.startsAt), endsAt: new Date(row.endsAt) };
}

export async function insertService(tx: Tx, fields: typeof services.$inferInsert) {
	const [service] = await tx.insert(services).values(fields).returning();
	return service;
}

export async function saveService(tx: Tx, before: ServiceRow, fields: Partial<ServiceRow>) {
	const [service] = await tx
		.update(services)
		.set(fields)
		.where(and(eq(services.id, before.id), eq(services.branchId, before.branchId)))
		.returning();
	return service;
}

export function liveBranchIds(tx: Tx, ids: string[]) {
	return tx
		.select({ id: branches.id })
		.from(branches)
		.where(and(inArray(branches.id, ids), isNull(branches.deletedAt)))
		.for('share');
}

export async function jointBranchIds(tx: Tx, serviceId: string) {
	const rows = await tx
		.select({ id: serviceBranches.branchId })
		.from(serviceBranches)
		.where(and(eq(serviceBranches.serviceId, serviceId), isNull(serviceBranches.deletedAt)))
		.orderBy(serviceBranches.branchId);
	return rows.map(({ id }) => id);
}

export async function replaceJointBranches(
	tx: Tx,
	serviceId: string,
	before: string[],
	after: string[]
) {
	const removed = before.filter((id) => !after.includes(id));
	const added = after.filter((id) => !before.includes(id));
	if (removed.length)
		await tx
			.update(serviceBranches)
			.set({ deletedAt: new Date() })
			.where(
				and(eq(serviceBranches.serviceId, serviceId), inArray(serviceBranches.branchId, removed))
			);
	if (added.length)
		await tx
			.insert(serviceBranches)
			.values(added.map((branchId) => ({ serviceId, branchId })))
			.onConflictDoUpdate({
				target: [serviceBranches.serviceId, serviceBranches.branchId],
				set: { deletedAt: null }
			});
}

const participant = alias(serviceBranches, 'participant');

export function gridRows(
	actor: Actor,
	branchId: string,
	timezone: string,
	from: string,
	to: string
) {
	return db
		.select({
			id: services.id,
			name: services.name,
			startsAt: services.startsAt,
			endsAt: services.endsAt,
			language: services.language,
			location: services.location,
			worshipLeader: services.worshipLeader,
			preCheckIn: services.preCheckIn,
			preCheckInClosesAt: services.preCheckInClosesAt,
			status: services.status,
			edited: services.edited,
			templateId: services.templateId,
			updatedAt: services.updatedAt,
			hostBranchId: branches.id,
			hostBranchName: branches.name,
			timezone: branches.timezone,
			templateName: serviceTemplates.name,
			templateLocation: serviceTemplates.location,
			templateWeekday: serviceTemplates.weekday,
			templateStartTime: serviceTemplates.startTime,
			personId: services.speakerPersonId,
			fullName: people.fullName,
			visitingName: services.visitingSpeakerName,
			church: services.visitingSpeakerChurch,
			joint: sql<boolean>`count(${serviceBranches.branchId}) > 0`
		})
		.from(services)
		.innerJoin(branches, eq(branches.id, services.branchId))
		.leftJoin(people, eq(people.id, services.speakerPersonId))
		.leftJoin(serviceTemplates, eq(serviceTemplates.id, services.templateId))
		.leftJoin(
			participant,
			and(
				eq(participant.serviceId, services.id),
				eq(participant.branchId, branchId),
				isNull(participant.deletedAt)
			)
		)
		.leftJoin(
			serviceBranches,
			and(eq(serviceBranches.serviceId, services.id), isNull(serviceBranches.deletedAt))
		)
		.where(
			and(
				isNull(services.deletedAt),
				isNull(branches.deletedAt),
				or(
					and(eq(services.branchId, branchId), writableBranches(actor, services.branchId)),
					and(eq(participant.branchId, branchId), writableBranches(actor, participant.branchId))
				),
				sql`${services.startsAt} >= ${from}::date::timestamp at time zone ${timezone}`,
				sql`${services.startsAt} < (${to}::date + 1)::timestamp at time zone ${timezone}`
			)
		)
		.groupBy(services.id, branches.id, people.id, serviceTemplates.id)
		.orderBy(asc(services.startsAt), asc(services.id));
}

export function publishDrafts(tx: Tx, actor: Actor, branchId: string, ids: string[]) {
	return tx
		.update(services)
		.set({ status: 'published' })
		.where(
			and(
				writableBranches(actor, services.branchId),
				eq(services.branchId, branchId),
				inArray(services.id, ids),
				isNull(services.deletedAt),
				eq(services.status, 'draft'),
				or(isNotNull(services.speakerPersonId), isNotNull(services.visitingSpeakerName))
			)
		)
		.returning({
			id: services.id,
			name: services.name,
			startsAt: services.startsAt,
			location: services.location,
			speakerPersonId: services.speakerPersonId
		});
}
