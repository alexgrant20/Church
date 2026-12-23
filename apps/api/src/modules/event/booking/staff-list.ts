import {
	eventPageQuery,
	eventText,
	type BookingView,
	type Currency,
	type StaffBookingRow
} from '@grii/shared';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { bookings } from '../../../db/schema';
import { NotFoundError } from '../../../errors';
import { bookingDetail } from './detail';
import type { Actor } from '../../scope/actor';
import { getReadableBranchIds } from '../../scope/scope';
import { readableEvent } from '../setup/event-service';
import {
	bookingCounts,
	bookingStats,
	eventBookingRows,
	findBookingRow,
	memberBookingRows
} from './list-repository';

const staffQuery = eventPageQuery.extend({
	status: z
		.enum(['pending', 'confirmed', 'waitlisted', 'cancelled', 'expired'], 'error_invalid')
		.optional(),
	refundDue: z
		.enum(['true', 'false'], 'error_invalid')
		.transform((value) => value === 'true')
		.optional(),
	q: eventText(200).optional()
});

type Row = Awaited<ReturnType<typeof memberBookingRows>>[number];
type Stats = Awaited<ReturnType<typeof bookingStats>>;

function bookingRow(row: Row, stats: Stats): Omit<StaffBookingRow, 'adjustedTotal'> {
	const { id, bookerName, ticketCode, total, currency, status, channel, refundDue, createdAt } =
		row;
	return {
		id,
		bookerName,
		ticketCode,
		total,
		currency: currency as Currency,
		status,
		channel,
		refundDue,
		createdAt: createdAt.toISOString(),
		...(stats.get(id) ?? { people: 0, checkedIn: 0, paid: 0 })
	};
}

export function bookingView(row: Row, stats: Stats, now = new Date()): BookingView {
	const { eventId, eventTitle, sessionId, sessionName, location, timezone, holdUntil } = row;
	return {
		...bookingRow(row, stats),
		eventId,
		eventTitle,
		sessionId,
		sessionName,
		sessionStartsAt: row.sessionStartsAt.toISOString(),
		location,
		timezone,
		holdUntil: holdUntil?.toISOString() ?? null,
		serverNow: now.toISOString()
	};
}

async function page(rows: Row[], limit: number, sortedBy: 'createdAt' | 'sessionStartsAt') {
	const items = rows.slice(0, limit);
	const last = items.at(-1);
	return {
		items,
		stats: await bookingStats(items.map(({ id }) => id)),
		nextCursor: last && rows.length > limit ? last[sortedBy].toISOString() + '/' + last.id : null
	};
}

export async function getBooking(actor: Actor, id: string) {
	const [row] = await findBookingRow(id, actor.personId, getReadableBranchIds(actor));
	if (!row) throw new NotFoundError();
	const view = bookingView(row, await bookingStats([id]));
	return bookingDetail(view, row.bookerPersonId === actor.personId, row.adjustment);
}

export async function listMyBookings(actor: Actor, query: unknown) {
	const { limit, cursor, when } = eventPageQuery
		.extend({ when: z.enum(['upcoming', 'past']).optional() })
		.parse(query);
	const result = await page(
		await memberBookingRows(actor.personId, limit + 1, cursor, when),
		limit,
		'sessionStartsAt'
	);
	return {
		items: result.items.map((row) => bookingView(row, result.stats)),
		nextCursor: result.nextCursor
	};
}

export async function listEventBookings(actor: Actor, eventId: string, query: unknown) {
	const { status, refundDue, q, limit, cursor } = staffQuery.parse(query);
	await readableEvent(actor, eventId);
	const scope = getReadableBranchIds(actor);
	const [rows, grouped] = await Promise.all([
		eventBookingRows(
			eventId,
			scope,
			limit + 1,
			[
				status ? eq(bookings.status, status) : undefined,
				refundDue === undefined ? undefined : eq(bookings.refundDue, refundDue)
			],
			cursor,
			q
		),
		bookingCounts(eventId, scope)
	]);
	const result = await page(rows, limit, 'createdAt');
	const counts = {
		all: 0,
		pending: 0,
		confirmed: 0,
		waitlisted: 0,
		cancelled: 0,
		expired: 0,
		refundDue: 0
	};
	for (const group of grouped) {
		counts[group.status] = group.count;
		counts.all += group.count;
		counts.refundDue += group.refunds;
	}
	return {
		items: result.items.map((row) => ({
			...bookingRow(row, result.stats),
			adjustedTotal: row.total + row.adjustment
		})),
		nextCursor: result.nextCursor,
		counts
	};
}
