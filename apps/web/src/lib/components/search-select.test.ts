import { expect, test } from 'bun:test';
import { matchItems } from './search-select';

const items = [
	{ value: '31.71', label: 'Kota Administrasi Jakarta Pusat' },
	{ value: '32.01', label: 'Kabupaten Bogor' },
	{ value: '32.71', label: 'Kota Bogor' }
];

test('matches by case-insensitive substring', () => {
	expect(matchItems(items, 'jakarta pusat').map((i) => i.value)).toEqual(['31.71']);
	expect(matchItems(items, 'BOGOR').map((i) => i.value)).toEqual(['32.01', '32.71']);
});

test('an empty query returns every item', () => {
	expect(matchItems(items, '  ')).toEqual(items);
});
