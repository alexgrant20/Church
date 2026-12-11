import { and, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { branches, events, eventSessions } from '../../../db/schema';
import { branchScope, type EventScope } from '../../event/setup/repository';

const sessionFields = {
	id: eventSessions.id,
	eventId: events.id,
	eventTitle: events.title,
	sessionName: eventSessions.name,
	branchId: branches.id,
	branchName: branches.name,
	timezone: branches.timezone,
	startsAt: eventSessions.startsAt,
	endsAt: eventSessions.endsAt
};

function sessionQuery() {
	return db
		.select(sessionFields)
		.from(eventSessions)
		.innerJoin(events, eq(events.id, eventSessions.eventId))
		.innerJoin(branches, eq(branches.id, events.branchId));
}

function liveDoorSessions(scope: EventScope) {
	return and(
		branchScope(scope),
		eq(events.status, 'published'),
		isNull(events.deletedAt),
		isNull(eventSessions.deletedAt),
		isNull(branches.deletedAt)
	);
}

export async function findDoorSession(id: string, scope: EventScope) {
	const [row] = await sessionQuery().where(and(liveDoorSessions(scope), eq(eventSessions.id, id)));
	return row;
}

export async function sessionCandidateBranches(scope: EventScope, now: Date, latest: Date) {
	const rows = await db
		.selectDistinct({ id: events.branchId })
		.from(eventSessions)
		.innerJoin(events, eq(events.id, eventSessions.eventId))
		.innerJoin(branches, eq(branches.id, events.branchId))
		.where(
			and(
				liveDoorSessions(scope),
				gt(eventSessions.endsAt, now),
				lte(eventSessions.startsAt, latest)
			)
		);
	return rows.map(({ id }) => id);
}

export function sessionPage(
	scope: EventScope,
	now: Date,
	windows: Map<number, [string, number][]>,
	limit: number,
	cursor?: [string, string]
) {
	const open = [...windows].map(([minutes, values]) =>
		and(
			inArray(
				events.branchId,
				values.map(([id]) => id)
			),
			lte(eventSessions.startsAt, new Date(+now + minutes * 60000))
		)
	);
	return sessionQuery()
		.where(
			and(
				liveDoorSessions(scope),
				gt(eventSessions.endsAt, now),
				or(...open),
				cursor
					? sql`(${eventSessions.startsAt}, ${eventSessions.id}) > (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
					: undefined
			)
		)
		.orderBy(eventSessions.startsAt, eventSessions.id)
		.limit(limit);
}
