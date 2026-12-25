import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db, type Tx } from '../../../db/client';
import {
	attachments,
	bookingPeople,
	bookings,
	eventAddOns,
	eventQuestions,
	events,
	eventSessions,
	ticketTypes
} from '../../../db/schema';
import { branchScope, liveBooking, type EventRow, type EventScope } from './repository';

const tables = {
	sessions: eventSessions,
	'ticket-types': ticketTypes,
	'add-ons': eventAddOns,
	questions: eventQuestions
};

export type PartKind = keyof typeof tables;
export type OrderedPartKind = Exclude<PartKind, 'sessions'>;
type PartTable = (typeof tables)[PartKind];

function liveParts(table: PartTable, event: EventRow) {
	return and(eq(table.eventId, event.id), isNull(table.deletedAt));
}

export async function partEventId(tx: Tx, kind: PartKind, id: string, scope: EventScope) {
	const table = tables[kind];
	const [row] = await tx
		.select({ eventId: table.eventId })
		.from(table)
		.innerJoin(events, eq(events.id, table.eventId))
		.where(
			and(eq(table.id, id), isNull(table.deletedAt), isNull(events.deletedAt), branchScope(scope))
		);
	return row?.eventId;
}

export async function findPart(tx: Tx, kind: PartKind, event: EventRow, id: string) {
	const table = tables[kind];
	const [row] = await tx
		.select()
		.from(table)
		.where(and(eq(table.id, id), liveParts(table, event)));
	return row;
}

/** Its tickets would lose their session at the door, or their price. */
export async function partHasLiveBookings(tx: Tx, kind: PartKind, id: string) {
	if (kind !== 'sessions' && kind !== 'ticket-types') return false;
	const [row] = await tx
		.select({ id: bookings.id })
		.from(bookings)
		.innerJoin(
			bookingPeople,
			and(eq(bookingPeople.bookingId, bookings.id), isNull(bookingPeople.deletedAt))
		)
		.where(
			and(
				eq(kind === 'sessions' ? bookings.sessionId : bookingPeople.ticketTypeId, id),
				liveBooking
			)
		)
		.limit(1);
	return !!row;
}

export async function insertPart(tx: Tx, kind: PartKind, event: EventRow, fields: object) {
	const table = tables[kind];
	const [row] = await tx
		.insert(table)
		.values({ ...fields, eventId: event.id })
		.returning({ id: table.id });
	return row.id;
}

export function savePart(tx: Tx, kind: PartKind, event: EventRow, id: string, fields: object) {
	const table = tables[kind];
	return tx
		.update(table)
		.set(fields)
		.where(and(eq(table.id, id), liveParts(table, event)));
}

export function listOrderedParts(tx: Tx, kind: OrderedPartKind, event: EventRow) {
	const table = tables[kind];
	return tx.select({ id: table.id, sort: table.sort }).from(table).where(liveParts(table, event));
}

export function savePartOrder(
	tx: Tx,
	kind: OrderedPartKind,
	event: EventRow,
	positions: { id: string; sort: number }[]
) {
	const table = tables[kind];
	const cases = sql.join(
		positions.map(({ id, sort }) => sql`when ${id}::uuid then ${sort}::smallint`),
		sql` `
	);
	return tx
		.update(table)
		.set({ sort: sql`case ${table.id} ${cases} end` })
		.where(
			and(
				liveParts(table, event),
				inArray(
					table.id,
					positions.map(({ id }) => id)
				)
			)
		);
}

export async function eventExtras(event: EventRow) {
	const [addOns, questions, cover] = await Promise.all([
		db
			.select()
			.from(eventAddOns)
			.where(liveParts(eventAddOns, event))
			.orderBy(eventAddOns.sort, eventAddOns.id),
		db
			.select()
			.from(eventQuestions)
			.where(liveParts(eventQuestions, event))
			.orderBy(eventQuestions.sort, eventQuestions.id),
		db.$count(
			attachments,
			and(
				eq(attachments.ownerId, event.id),
				eq(attachments.ownerType, 'event_cover'),
				isNull(attachments.deletedAt)
			)
		)
	]);
	const coverUrl = cover ? '/api/events/' + event.id + '/cover?size=thumb' : null;
	return { addOns, questions, coverUrl };
}
