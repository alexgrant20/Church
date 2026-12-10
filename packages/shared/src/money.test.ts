import { expect, test } from 'bun:test';
import { formatMoney, toMinor } from './money';

test('formats the minor units of each currency with its required decimals', () => {
	expect(formatMoney(1250000, 'IDR')).toBe('Rp\u00a01.250.000');
	expect(formatMoney(1050, 'SGD')).toBe('SGD\u00a010.50');
	expect(formatMoney(500, 'JPY')).toBe('¥500');
});

test('parses decimal and grouped values exactly', () => {
	expect(toMinor('10.5', 'SGD')).toBe(1050);
	expect(toMinor('1.250.000', 'IDR')).toBe(1250000);
	expect(toMinor('abc', 'IDR')).toBeNull();
	expect(toMinor('10.001', 'SGD')).toBeNull();
	expect(toMinor('1.25.000', 'IDR')).toBeNull();
	expect(toMinor('9007199254740992', 'JPY')).toBeNull();
});
