import { expect, test } from 'bun:test';
import { formatHistoryDate, personValue } from './format';

const today = new Date(2024, 11, 1, 12);

test.each([
	[new Date(2024, 11, 1, 0, 5), 'Today 00:05'],
	[new Date(2024, 10, 30, 23, 59), 'Yesterday 23:59'],
	[new Date(2024, 10, 3, 9, 30), 'Sun 3 Nov 09:30']
])('formats history at %s as %s', (date, expected) => {
	expect<string>(formatHistoryDate(date, today)).toBe(expected);
});

test('missing person values use the display dash', () => {
	for (const value of [null, undefined, '']) expect(personValue('nickname', value)).toBe('—');
});
