import { expect, test } from 'bun:test';
import { toMinor } from '@grii/shared';
import { moneyInput } from './money';

test('money input keeps the currency separators and sign for parsing', () => {
	expect(moneyInput(1_250_000, 'IDR')).toBe('1.250.000');
	expect(moneyInput(-125050, 'SGD')).toBe('-1,250.50');
	expect(toMinor(moneyInput(-125050, 'SGD'), 'SGD')).toBe(-125050);
});
