import { expect, test } from 'bun:test';
import { checkInWindow, isOpen } from './window';

test('check-in includes opening time and excludes the end of service', () => {
	const startsAt = new Date('2026-12-10T08:00:00+07:00');
	const endsAt = new Date('2026-12-10T10:00:00+07:00');
	const window = checkInWindow({ startsAt, endsAt }, 60);
	expect(isOpen(window, new Date('2026-12-10T06:59:59+07:00'))).toBe(false);
	expect(isOpen(window, new Date('2026-12-10T07:00:00+07:00'))).toBe(true);
	expect(isOpen(window, endsAt)).toBe(false);
});
