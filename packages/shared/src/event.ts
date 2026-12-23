import { z } from 'zod';

import type { Currency } from './money';

export const eventText = (max: number) =>
	z
		.string('error_invalid')
		.trim()
		.min(1, 'error_required')
		.max(max, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid');
export const eventInstant = z.iso.datetime({ offset: true, error: 'error_invalid' });
export const positiveEventCount = z
	.number('error_invalid')
	.int('error_invalid')
	.min(1, 'error_invalid')
	.max(2147483647, 'error_invalid');
export const eventUuid = z.uuid('error_invalid');

const fields = z.object({
	title: eventText(200),
	description: z
		.string('error_invalid')
		.max(20_000, 'error_invalid')
		.regex(/^[^\0]*$/, 'error_invalid'),
	location: eventText(200),
	audience: z.enum(['public', 'members'], 'error_invalid'),
	quota: positiveEventCount.nullable(),
	maxPeoplePerBooking: positiveEventCount.max(50, 'error_invalid'),
	oneBookingPerPerson: z.boolean('error_invalid'),
	namesRequired: z.boolean('error_invalid'),
	askAddress: z.boolean('error_invalid'),
	bookingOpensAt: eventInstant,
	bookingClosesAt: eventInstant,
	alsoBranchIds: z.array(eventUuid, 'error_invalid')
});

export const eventInput = fields
	.extend({
		branchId: eventUuid,
		description: fields.shape.description.default(''),
		audience: fields.shape.audience.default('public'),
		quota: fields.shape.quota.default(null),
		maxPeoplePerBooking: fields.shape.maxPeoplePerBooking.default(10),
		oneBookingPerPerson: fields.shape.oneBookingPerPerson.default(true),
		namesRequired: fields.shape.namesRequired.default(true),
		askAddress: fields.shape.askAddress.default(false),
		alsoBranchIds: fields.shape.alsoBranchIds.default([])
	})
	.refine((input) => Date.parse(input.bookingOpensAt) < Date.parse(input.bookingClosesAt), {
		path: ['bookingClosesAt'],
		message: 'error_invalid'
	});
export const eventPatch = fields.partial();
export type EventInput = z.input<typeof eventInput>;

export type EventSummary = {
	id: string;
	title: string;
	coverUrl: string | null;
	firstStartsAt: string;
	timezone: string;
	location: string;
	audience: 'public' | 'members';
	priceFrom: number | null;
	currency: Currency;
	bookingOpen: boolean;
	full: boolean;
};

export type EventDetail = EventSummary & {
	description: string;
	bookingOpensAt: string;
	bookingClosesAt: string;
	placesLeft: number | null;
	maxPeoplePerBooking: number;
	oneBookingPerPerson: boolean;
	namesRequired: boolean;
	askAddress: boolean;
	onlinePayment: boolean;
	counterInstructions: string;
	sessions: {
		id: string;
		name: string;
		startsAt: string;
		endsAt: string;
		location: string | null;
		placesLeft: number | null;
	}[];
	ticketTypes: {
		id: string;
		name: string;
		price: number;
		regularPrice?: number;
		earlyPrice?: number | null;
		earlyUntil?: string | null;
		minAge: number | null;
		maxAge: number | null;
		placesLeft: number | null;
	}[];
	addOns: {
		id: string;
		name: string;
		price: number;
		choices: string[] | null;
		placesLeft: number | null;
	}[];
	questions: {
		id: string;
		label: string;
		kind: 'text' | 'choice' | 'yes_no';
		choices: string[] | null;
		required: boolean;
		perPerson: boolean;
	}[];
};

export const eventPageQuery = z.object({
	cursor: z
		.string('error_invalid')
		.transform((value) => value.split('/'))
		.pipe(z.tuple([eventInstant, eventUuid], 'error_invalid'))
		.optional(),
	limit: z.coerce
		.number('error_invalid')
		.int('error_invalid')
		.min(1, 'error_invalid')
		.max(100, 'error_invalid')
		.default(50)
});
