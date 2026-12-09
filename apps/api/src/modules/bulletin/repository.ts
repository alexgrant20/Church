import { and, asc, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import { alias, type SelectedFields } from 'drizzle-orm/pg-core';
import { db } from '../../db/client';
import {
	announcementBranches,
	announcements,
	branches,
	people,
	serviceBranches,
	services
} from '../../db/schema';

const branchFields = { code: branches.code, name: branches.name };

export function publicBranches(limit: number, search?: string, cursor?: [string, string]) {
	const pattern = search ? '%' + search.replace(/[\\%_]/g, '\\$&') + '%' : undefined;
	return db
		.select(branchFields)
		.from(branches)
		.where(
			and(
				isNull(branches.deletedAt),
				pattern ? or(ilike(branches.name, pattern), ilike(branches.code, pattern)) : undefined,
				cursor
					? sql`(${branches.name}, ${branches.code}) > (${cursor[0]}, ${cursor[1]})`
					: undefined
			)
		)
		.orderBy(asc(branches.name), asc(branches.code))
		.limit(limit);
}

export async function publicBranch(code: string) {
	const [row] = await db
		.select({ id: branches.id, ...branchFields, timezone: branches.timezone })
		.from(branches)
		.where(and(eq(branches.code, code), isNull(branches.deletedAt)));
	return row;
}

export function currentAnnouncements(branchId: string, today: string, limit?: number) {
	const rows = db
		.select({
			id: announcements.id,
			title: announcements.title,
			body: announcements.body,
			eventDate: announcements.eventDate,
			linkUrl: announcements.linkUrl,
			showFrom: announcements.showFrom,
			showUntil: announcements.showUntil
		})
		.from(announcements)
		.innerJoin(branches, and(eq(branches.id, announcements.branchId), isNull(branches.deletedAt)))
		.leftJoin(
			announcementBranches,
			and(
				eq(announcementBranches.announcementId, announcements.id),
				eq(announcementBranches.branchId, branchId),
				isNull(announcementBranches.deletedAt)
			)
		)
		.where(
			and(
				isNull(announcements.deletedAt),
				or(eq(announcements.branchId, branchId), eq(announcementBranches.branchId, branchId)),
				lte(announcements.showFrom, today),
				gte(announcements.showUntil, today)
			)
		)
		.orderBy(desc(announcements.showFrom), desc(announcements.id));
	return limit === undefined ? rows : rows.limit(limit);
}

const participant = alias(serviceBranches, 'participant');
const projection = {
	id: services.id,
	name: services.name,
	startsAt: services.startsAt,
	endsAt: services.endsAt,
	timezone: branches.timezone,
	language: services.language,
	location: services.location,
	worshipLeader: services.worshipLeader,
	hostBranchName: branches.name,
	joint: sql<boolean>`count(${serviceBranches.branchId}) > 0`,
	speakerId: people.id,
	speakerName: people.fullName,
	visitingName: services.visitingSpeakerName
};
const sermon = { sermonTitle: services.sermonTitle, biblePassage: services.biblePassage };

function publishedRows<T extends SelectedFields>(
	fields: T,
	filter: SQL | undefined,
	branchId?: string
) {
	const rows = db
		.select({ ...projection, ...fields })
		.from(services)
		.$dynamic()
		.innerJoin(branches, and(eq(branches.id, services.branchId), isNull(branches.deletedAt)))
		.leftJoin(people, and(eq(people.id, services.speakerPersonId), isNull(people.deletedAt)))
		.leftJoin(
			serviceBranches,
			and(eq(serviceBranches.serviceId, services.id), isNull(serviceBranches.deletedAt))
		)
		.leftJoin(
			participant,
			and(
				eq(participant.serviceId, services.id),
				branchId ? eq(participant.branchId, branchId) : sql`false`,
				isNull(participant.deletedAt)
			)
		);
	return rows
		.where(
			and(
				eq(services.status, 'published'),
				isNull(services.deletedAt),
				filter,
				branchId
					? or(eq(services.branchId, branchId), eq(participant.branchId, branchId))
					: undefined
			)
		)
		.groupBy(services.id, branches.id, people.id);
}

export function weekServices(branchId: string, timezone: string, from: string, to: string) {
	return publishedRows(
		{},
		sql`
		${services.startsAt} >= ${from}::date::timestamp at time zone ${timezone}
		and ${services.startsAt} < (${to}::date + 1)::timestamp at time zone ${timezone}
	`,
		branchId
	).orderBy(asc(services.startsAt), asc(services.id));
}

type Window = {
	after?: Date;
	before?: Date;
	past?: boolean;
	limit?: number;
	cursor?: [string, string];
};

export function worshipRows(branchId: string, { after, before, past, limit, cursor }: Window) {
	const key = sql`(${services.startsAt}, ${services.id})`;
	const page =
		cursor && sql`${key} ${past ? sql`<` : sql`>`} (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`;
	const filter = and(
		after ? gte(services.startsAt, after) : undefined,
		before ? sql`${services.startsAt} < ${before.toISOString()}::timestamptz` : undefined,
		past ? sql`${services.summary} <> ''` : undefined,
		page
	);
	const order = past ? desc : asc;
	const excerpt = past ? sql<string>`left(${services.summary}, 600)` : sql<null>`null`;
	const rows = publishedRows({ ...sermon, excerpt }, filter, branchId).orderBy(
		order(services.startsAt),
		order(services.id)
	);
	return limit === undefined ? rows : rows.limit(limit);
}

export async function detailRow(id: string) {
	const [row] = await publishedRows(
		{
			...sermon,
			summary: services.summary,
			summaryUpdatedAt: services.summaryUpdatedAt
		},
		eq(services.id, id)
	);
	return row;
}
