import { and, eq, gt, inArray, isNotNull, isNull, max, min, or, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import {
	attachments,
	branches,
	eventAddOns,
	eventBranches,
	eventQuestions,
	events,
	eventSessions,
	ticketTypes
} from '../../../db/schema';
import { branchScope, type EventScope } from './repository';

const liveEvent = and(eq(events.status, 'published'), isNull(events.deletedAt));
const liveBranch = and(eq(branches.id, events.branchId), isNull(branches.deletedAt));
const firstStart = min(eventSessions.startsAt).mapWith(eventSessions.startsAt);
const liveCover = and(
	eq(attachments.ownerId, events.id),
	eq(attachments.ownerType, 'event_cover'),
	isNull(attachments.deletedAt)
);

const summaryFields = {
	id: events.id,
	title: events.title,
	location: events.location,
	timezone: branches.timezone,
	audience: events.audience,
	currency: events.currency,
	bookingOpensAt: events.bookingOpensAt,
	bookingClosesAt: events.bookingClosesAt,
	quota: events.quota,
	heldCount: events.heldCount,
	firstStartsAt: firstStart,
	hasCover: sql<boolean>`bool_or(${attachments.id} is not null)`
};

export function publicEventRows(
	branchId: string,
	now: Date,
	limit: number,
	cursor?: [string, string]
) {
	return db
		.select(summaryFields)
		.from(events)
		.innerJoin(branches, liveBranch)
		.innerJoin(
			eventSessions,
			and(eq(eventSessions.eventId, events.id), isNull(eventSessions.deletedAt))
		)
		.leftJoin(attachments, liveCover)
		.leftJoin(
			eventBranches,
			and(
				eq(eventBranches.eventId, events.id),
				eq(eventBranches.branchId, branchId),
				isNull(eventBranches.deletedAt)
			)
		)
		.where(and(liveEvent, or(eq(events.branchId, branchId), isNotNull(eventBranches.eventId))))
		.groupBy(events.id, branches.timezone)
		.having(
			and(
				gt(max(eventSessions.endsAt), now.toISOString()),
				cursor &&
					sql`(${firstStart}, ${events.id}) > (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
			)
		)
		.orderBy(firstStart, events.id)
		.limit(limit);
}

export async function publicEventRow(id: string, scope: EventScope = 'all') {
	const [row] = await db
		.select({
			...summaryFields,
			branchId: events.branchId,
			description: events.description,
			maxPeoplePerBooking: events.maxPeoplePerBooking,
			oneBookingPerPerson: events.oneBookingPerPerson,
			namesRequired: events.namesRequired,
			askAddress: events.askAddress
		})
		.from(events)
		.innerJoin(branches, liveBranch)
		.innerJoin(
			eventSessions,
			and(eq(eventSessions.eventId, events.id), isNull(eventSessions.deletedAt))
		)
		.leftJoin(attachments, liveCover)
		.where(and(eq(events.id, id), liveEvent, branchScope(scope)))
		.groupBy(events.id, branches.timezone);
	return row;
}

export async function publicSchedule(ids: string[]) {
	if (!ids.length) return { sessions: [], tickets: [] };
	const [sessions, tickets] = await Promise.all([
		db
			.select({
				id: eventSessions.id,
				eventId: eventSessions.eventId,
				name: eventSessions.name,
				startsAt: eventSessions.startsAt,
				endsAt: eventSessions.endsAt,
				location: eventSessions.location,
				capacity: eventSessions.capacity,
				heldCount: eventSessions.heldCount
			})
			.from(eventSessions)
			.where(and(inArray(eventSessions.eventId, ids), isNull(eventSessions.deletedAt)))
			.orderBy(eventSessions.startsAt, eventSessions.id),
		db
			.select({
				id: ticketTypes.id,
				eventId: ticketTypes.eventId,
				name: ticketTypes.name,
				price: ticketTypes.price,
				earlyPrice: ticketTypes.earlyPrice,
				earlyUntil: ticketTypes.earlyUntil,
				minAge: ticketTypes.minAge,
				maxAge: ticketTypes.maxAge,
				quota: ticketTypes.quota,
				heldCount: ticketTypes.heldCount
			})
			.from(ticketTypes)
			.where(and(inArray(ticketTypes.eventId, ids), isNull(ticketTypes.deletedAt)))
			.orderBy(ticketTypes.sort, ticketTypes.id)
	]);
	return { sessions, tickets };
}

export async function publicExtras(id: string) {
	const [addOns, questions] = await Promise.all([
		db
			.select({
				id: eventAddOns.id,
				name: eventAddOns.name,
				price: eventAddOns.price,
				choices: eventAddOns.choices,
				stock: eventAddOns.stock,
				heldCount: eventAddOns.heldCount
			})
			.from(eventAddOns)
			.where(and(eq(eventAddOns.eventId, id), isNull(eventAddOns.deletedAt)))
			.orderBy(eventAddOns.sort, eventAddOns.id),
		db
			.select({
				id: eventQuestions.id,
				label: eventQuestions.label,
				kind: eventQuestions.kind,
				choices: eventQuestions.choices,
				required: eventQuestions.required,
				perPerson: eventQuestions.perPerson
			})
			.from(eventQuestions)
			.where(and(eq(eventQuestions.eventId, id), isNull(eventQuestions.deletedAt)))
			.orderBy(eventQuestions.sort, eventQuestions.id)
	]);
	return { addOns, questions };
}
