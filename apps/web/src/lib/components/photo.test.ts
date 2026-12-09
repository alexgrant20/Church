import { expect, test } from 'bun:test';
import { squareCrop } from './photo';

test('centres an upright portrait and clamps a zoomed crop to both edges', () => {
	expect(squareCrop(3000, 4000, 1, 0.5, 0.5)).toEqual({ x: 0, y: 500, size: 3000 });
	expect(squareCrop(3000, 4000, 2, -1, 2)).toEqual({ x: 0, y: 2500, size: 1500 });
});
