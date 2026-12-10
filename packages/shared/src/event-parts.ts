import { z } from 'zod';
import { eventInstant, eventText, eventUuid, positiveEventCount } from './event';

const price = z.int('error_invalid').min(0, 'error_invalid');
const age = z
	.int('error_invalid')
	.min(0, 'error_invalid')
	.max(32767, 'error_invalid')
	.nullable()
	.default(null);
const sort = z.int('error_invalid').min(0, 'error_invalid').max(32767, 'error_invalid').default(0);
const choices = z
	.array(z.string().trim(), 'error_invalid')
	.min(2, 'error_invalid')
	.max(20, 'error_invalid')
	.refine(
		(items) =>
			items.every((item) => item && !item.includes('\0')) && new Set(items).size === items.length,
		'error_invalid'
	)
	.nullable()
	.default(null);

export const sessionInput = z
	.object({
		name: eventText(200),
		startsAt: eventInstant,
		endsAt: eventInstant,
		location: eventText(200).nullable().default(null),
		capacity: positiveEventCount.nullable().default(null)
	})
	.refine((input) => Date.parse(input.endsAt) > Date.parse(input.startsAt), {
		path: ['endsAt'],
		message: 'error_invalid'
	});

export const ticketTypeInput = z
	.object({
		name: eventText(200),
		price,
		earlyPrice: price.nullable().default(null),
		earlyUntil: eventInstant.nullable().default(null),
		minAge: age,
		maxAge: age,
		quota: positiveEventCount.nullable().default(null),
		sort
	})
	.superRefine((input, ctx) => {
		const { earlyPrice, earlyUntil, price, minAge, maxAge } = input;
		if (earlyPrice !== null && earlyUntil === null)
			ctx.addIssue({ code: 'custom', path: ['earlyUntil'], message: 'error_required' });
		if (earlyUntil !== null && earlyPrice === null)
			ctx.addIssue({ code: 'custom', path: ['earlyPrice'], message: 'error_required' });
		if (earlyPrice !== null && earlyPrice >= price)
			ctx.addIssue({ code: 'custom', path: ['earlyPrice'], message: 'error_invalid' });
		if (minAge !== null && maxAge !== null && minAge > maxAge)
			ctx.addIssue({ code: 'custom', path: ['maxAge'], message: 'error_invalid' });
	});

export const addOnInput = z.object({
	name: eventText(200),
	price,
	stock: positiveEventCount.nullable().default(null),
	choices,
	sort
});

export const questionInput = z
	.object({
		label: eventText(200),
		kind: z.enum(['text', 'choice', 'yes_no'], 'error_invalid'),
		choices,
		required: z.boolean('error_invalid').default(false),
		perPerson: z.boolean('error_invalid').default(false),
		sort
	})
	.superRefine(({ kind, choices }, ctx) => {
		if ((kind === 'choice') !== (choices !== null)) {
			ctx.addIssue({
				code: 'custom',
				path: ['choices'],
				message: kind === 'choice' ? 'error_required' : 'error_invalid'
			});
		}
	});

export const orderedEventPartKind = z.enum(
	['ticket-types', 'add-ons', 'questions'],
	'error_invalid'
);
export const eventPartKind = z.enum(['sessions', ...orderedEventPartKind.options], 'error_invalid');
export const eventPartOrder = z.object({
	ids: z
		.array(eventUuid, 'error_invalid')
		.max(32768, 'error_invalid')
		.refine((ids) => new Set(ids).size === ids.length, 'error_invalid')
});
