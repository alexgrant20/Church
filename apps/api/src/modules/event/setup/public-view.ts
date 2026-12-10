import type { EventSummary, Currency } from '@grii/shared';
import type { publicEventRows, publicSchedule } from './public-repository';

type SummaryRow = Awaited<ReturnType<typeof publicEventRows>>[number];
type Schedule = Awaited<ReturnType<typeof publicSchedule>>;

export function placesLeft(capacity: number | null, held: number) {
	return capacity === null ? null : Math.max(0, capacity - held);
}

export function ticketPrice(ticket: Schedule['tickets'][number], now: Date) {
	return ticket.earlyPrice !== null && ticket.earlyUntil && now < ticket.earlyUntil
		? ticket.earlyPrice
		: ticket.price;
}

export function summarizeEvent(
	event: SummaryRow,
	{ sessions, tickets }: Schedule,
	now: Date
): EventSummary {
	const {
		id,
		title,
		location,
		timezone,
		audience,
		currency,
		firstStartsAt,
		bookingOpensAt,
		bookingClosesAt
	} = event;
	return {
		id,
		title,
		location,
		timezone,
		audience,
		currency: currency as Currency,
		coverUrl: event.hasCover ? '/api/public/events/' + id + '/cover?size=thumb' : null,
		firstStartsAt: firstStartsAt.toISOString(),
		priceFrom: tickets.length
			? Math.min(...tickets.map((ticket) => ticketPrice(ticket, now)))
			: null,
		bookingOpen: now >= bookingOpensAt && now < bookingClosesAt,
		full:
			placesLeft(event.quota, event.heldCount) === 0 ||
			!sessions.some(
				(session) => session.endsAt > now && placesLeft(session.capacity, session.heldCount) !== 0
			) ||
			!tickets.some((ticket) => placesLeft(ticket.quota, ticket.heldCount) !== 0)
	};
}
