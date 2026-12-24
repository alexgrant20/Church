import { expect, test } from 'bun:test';
import { formatWhen } from './when';

const jakarta = 'Asia/Jakarta';

test('dates follow the language and times keep the colon', () => {
	expect(formatWhen('2026-12-24T07:30:00Z', jakarta, 'id')).toBe('Kam, 24 Des, 14:30');
	expect(formatWhen(new Date('2026-12-24T07:30:00Z'), jakarta, 'en', true)).toBe(
		'Thu, 24 Dec 2026, 14:30'
	);
});

test('the day is the one in the given time zone', () => {
	expect(formatWhen('2026-12-31T17:30:00Z', jakarta, 'id', true)).toBe('Jum, 1 Jan 2027, 00:30');
});
