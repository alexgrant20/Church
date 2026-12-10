import { addOnInput, questionInput, sessionInput, ticketTypeInput } from '@grii/shared';
import { z } from 'zod';
import { ValidationError } from '../../../errors';
import type { PartKind } from './parts-repository';

const patch = z.looseObject({});

export function partFields(kind: PartKind, input: unknown, before: object = {}) {
	const previous = Object.fromEntries(
		Object.entries(before).map(([key, value]) => [
			key,
			value instanceof Date ? value.toISOString() : value
		])
	);
	const next = { ...previous, ...patch.parse(input) };
	switch (kind) {
		case 'sessions': {
			const { startsAt, endsAt, ...fields } = sessionInput.parse(next);
			return { ...fields, startsAt: new Date(startsAt), endsAt: new Date(endsAt) };
		}
		case 'ticket-types': {
			const { earlyUntil, ...fields } = ticketTypeInput.parse(next);
			return { ...fields, earlyUntil: earlyUntil === null ? null : new Date(earlyUntil) };
		}
		case 'add-ons':
			return addOnInput.parse(next);
		case 'questions':
			return questionInput.parse(next);
	}
}

export function validateEarlyBird(firstStartsAt: Date | undefined, earlyUntil: Date | null) {
	if (firstStartsAt && earlyUntil && earlyUntil >= firstStartsAt)
		throw new ValidationError({ earlyUntil: 'error_invalid' });
}
