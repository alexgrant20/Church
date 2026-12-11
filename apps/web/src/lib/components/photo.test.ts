import { expect, test } from 'bun:test';
import { cropRect } from './photo';

test('centres an upright portrait and clamps a zoomed crop to both edges', () => {
	expect(cropRect({ width: 3000, height: 4000 }, 1)).toEqual({
		x: 0,
		y: 500,
		width: 3000,
		height: 3000
	});
	expect(cropRect({ width: 3000, height: 4000 }, 1, 2, -1, 2)).toEqual({
		x: 0,
		y: 2500,
		width: 1500,
		height: 1500
	});
});

test('centres a 16:9 cover crop in a wide image', () => {
	const crop = cropRect({ width: 4000, height: 1000 }, 16 / 9);
	expect(Math.round(crop.width)).toBe(1778);
	expect(crop.height).toBe(1000);
	expect(crop.x * 2 + crop.width).toBe(4000);
	expect(crop.y).toBe(0);
});
