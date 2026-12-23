import { z } from 'zod';
import { eventText, eventUuid } from './event';
import type { Currency } from './money';

const answers = z.array(z.object({ questionId: eventUuid, value: eventText(2000) }));
const addOns = z.array(z.object({ addOnId: eventUuid, choice: eventText(200).optional() }));

export const bookingInput = z.object({
	sessionId: eventUuid,
	people: z
		.array(
			z.object({
				personId: eventUuid.optional(),
				name: eventText(200).optional(),
				birthDate: z.iso.date('error_invalid').optional(),
				ticketTypeId: eventUuid,
				addOns,
				answers
			})
		)
		.min(1, 'error_required')
		.max(50, 'error_too_many'),
	answers,
	guest: z
		.object({
			name: eventText(200),
			email: z.email('error_invalid').optional(),
			phone: eventText(40),
			address: eventText(500).optional(),
			consent: z.literal(true, 'error_required')
		})
		.optional()
});

export type BookingInput = z.infer<typeof bookingInput>;
export type BookingStatus = 'pending' | 'confirmed' | 'waitlisted' | 'cancelled' | 'expired';
export type BookingChannel = 'online' | 'counter';

type BookingRow = {
	id: string;
	ticketCode: string;
	bookerName: string | null;
	people: number;
	total: number;
	paid: number;
	currency: Currency;
	status: BookingStatus;
	channel: BookingChannel;
	refundDue: boolean;
	checkedIn: number;
	createdAt: string;
};

export type StaffBookingRow = BookingRow & { adjustedTotal: number };

export type BookingView = BookingRow & {
	eventId: string;
	eventTitle: string;
	sessionId: string;
	sessionName: string;
	sessionStartsAt: string;
	location: string;
	timezone: string;
	holdUntil: string | null;
	serverNow: string;
};

export type BookingDetail = BookingView & {
	attendees: { id: string; name: string | null }[];
	due: number;
	refundable: number;
	canCancel: boolean;
	replay: Pick<BookingInput, 'sessionId' | 'people' | 'answers'> | null;
};

export type WaitlistView = {
	position: number;
	placesAhead: number;
	estimate: string | null;
	timezone: string;
	holdMinutes: number;
};
