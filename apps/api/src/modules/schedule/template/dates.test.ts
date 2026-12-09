import { expect, test } from 'bun:test';
import { shiftToWeekday } from './dates';

test('weekday changes stay in the same Sunday-to-Saturday week', () => {
	expect(shiftToWeekday('2027-02-07', 0, 3)).toBe('2027-02-10');
	expect(shiftToWeekday('2027-02-10', 3, 0)).toBe('2027-02-07');
});
