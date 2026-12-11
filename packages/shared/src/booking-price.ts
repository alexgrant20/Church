import type { BookingInput } from './booking';
import type { EventDetail } from './event';

export type Needs = {
	sessionId: string;
	people: number;
	ticketTypes: Record<string, number>;
	addOns: Record<string, number>;
};

export function bookingTicketPrice(
	ticket: {
		price: number;
		regularPrice?: number;
		earlyPrice?: number | null;
		earlyUntil?: string | Date | null;
	},
	now: Date
) {
	if (ticket.earlyPrice != null && ticket.earlyUntil && now < new Date(ticket.earlyUntil))
		return ticket.earlyPrice;
	return ticket.regularPrice ?? ticket.price;
}

export function priceBooking(
	event: EventDetail,
	input: Pick<BookingInput, 'sessionId' | 'people'>,
	now: Date
) {
	const needs: Needs = {
		sessionId: input.sessionId,
		people: input.people.length,
		ticketTypes: {},
		addOns: {}
	};
	const tickets = new Map(event.ticketTypes.map((ticket) => [ticket.id, ticket]));
	const extras = new Map(event.addOns.map((addOn) => [addOn.id, addOn]));
	let total = 0;
	const lines = input.people.map((person, index) => {
		const { ticketTypeId } = person;
		const ticket = tickets.get(ticketTypeId);
		if (!ticket) throw new RangeError('Unknown ticket type');
		const price = bookingTicketPrice(ticket, now);
		needs.ticketTypes[ticketTypeId] = (needs.ticketTypes[ticketTypeId] ?? 0) + 1;
		total += price;
		const addOns = person.addOns.map(({ addOnId, choice }) => {
			const addOn = extras.get(addOnId);
			if (!addOn) throw new RangeError('Unknown add-on');
			needs.addOns[addOnId] = (needs.addOns[addOnId] ?? 0) + 1;
			total += addOn.price;
			return { addOnId, choice: choice ?? null, price: addOn.price };
		});
		return { index, ticketTypeId, price, addOns };
	});
	return { lines, total, needs };
}

export type BookingQuote = Pick<ReturnType<typeof priceBooking>, 'lines' | 'total'>;
