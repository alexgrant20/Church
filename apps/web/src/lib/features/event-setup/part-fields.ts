import {
	addOnInput,
	questionInput,
	sessionInput,
	ticketTypeInput,
	toMinor,
	type Currency
} from '@grii/shared';
import { m } from '$lib/paraglide/messages.js';
import { moneyInput } from '$lib/utils/money';
import { instant, localDateTime, numberOrNull } from './event-fields';

const schemas = {
	sessions: sessionInput,
	'ticket-types': ticketTypeInput,
	'add-ons': addOnInput,
	questions: questionInput
};
export type PartKind = keyof typeof schemas;
export type Part = { id: string; name?: string; label?: string; sort?: number };
type Field = {
	key: string;
	label: string;
	type: 'text' | 'money' | 'number' | 'date' | 'check' | 'choice' | 'lines';
};
type FieldType = Field['type'];

function field(key: string, label: string, type: FieldType = 'text'): Field {
	return { key, label, type };
}

export function partFields(kind: PartKind) {
	switch (kind) {
		case 'sessions':
			return [
				field('name', m.name()),
				field('startsAt', m.setup_starts(), 'date'),
				field('endsAt', m.setup_ends(), 'date'),
				field('location', m.service_location()),
				field('capacity', m.setup_capacity(), 'number')
			];
		case 'ticket-types':
			return [
				field('name', m.name()),
				field('price', m.setup_price(), 'money'),
				field('earlyPrice', m.setup_early_price(), 'money'),
				field('earlyUntil', m.setup_early_until(), 'date'),
				field('minAge', m.setup_min_age(), 'number'),
				field('maxAge', m.setup_max_age(), 'number'),
				field('quota', m.setup_quota(), 'number')
			];
		case 'add-ons':
			return [
				field('name', m.name()),
				field('price', m.setup_price(), 'money'),
				field('stock', m.setup_stock(), 'number'),
				field('choices', m.setup_choices(), 'lines')
			];
		case 'questions':
			return [
				field('label', m.setup_question()),
				field('kind', m.setup_question_kind(), 'choice'),
				field('choices', m.setup_choices(), 'lines'),
				field('required', m.setup_required(), 'check'),
				field('perPerson', m.setup_per_person(), 'check')
			];
	}
}

export function initialFields(
	kind: PartKind,
	item: Part | undefined,
	currency: Currency,
	timezone: string
) {
	const values: Record<string, unknown> = { ...item };
	return Object.fromEntries(
		partFields(kind).map(({ key, type }) => {
			const value = values[key];
			if (type === 'check') return [key, String(value === true)];
			if (type === 'choice') return [key, value?.toString() ?? 'text'];
			if (type === 'money')
				return [key, typeof value === 'number' ? moneyInput(value, currency) : ''];
			if (type === 'date')
				return [key, localDateTime(value as string | Date | undefined, timezone)];
			return [key, Array.isArray(value) ? value.join('\n') : (value?.toString() ?? '')];
		})
	);
}

function parseField(
	key: string,
	type: FieldType,
	value: string,
	currency: Currency,
	timezone: string
) {
	switch (type) {
		case 'check':
			return value === 'true';
		case 'money':
			return value ? (toMinor(value, currency) ?? NaN) : null;
		case 'number':
			return numberOrNull(value);
		case 'date':
			return !value && key === 'earlyUntil' ? null : instant(value, timezone);
		case 'lines':
			return value.trim()
				? value
						.trim()
						.split(/\r?\n/)
						.filter((line) => line.trim())
				: null;
		default:
			return key === 'location' && !value.trim() ? null : value;
	}
}

export function parsePart(
	kind: PartKind,
	values: Record<string, string>,
	currency: Currency,
	timezone: string
) {
	const fields = partFields(kind).map(({ key, type }) => [
		key,
		key === 'choices' && kind === 'questions' && values.kind !== 'choice'
			? null
			: parseField(key, type, values[key], currency, timezone)
	]);
	return schemas[kind].safeParse(Object.fromEntries(fields));
}
