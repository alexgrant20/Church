import { afterEach, expect, test } from 'bun:test';
import { overwriteGetLocale } from '$lib/paraglide/runtime.js';
import { formatHistoryDate } from './format';
import { serviceDay, sessionTime } from '$lib/components/service-format';
import { formatClock, isStaffRoute, offeredOn, screenLocale } from './locale';

afterEach(() => overwriteGetLocale(() => 'en'));

test('member screens keep the chosen language', () => {
	expect(screenLocale('en', '/(member)/me')).toBe('en');
	expect(screenLocale('id', '/(public)/events')).toBe('id');
});

test('a saved language that is not offered shows Indonesian', () => {
	expect(screenLocale('fr', '/(member)/me')).toBe('id');
	expect(screenLocale('', null)).toBe('id');
});

test('staff and door screens offer Indonesian and English only', () => {
	expect(isStaffRoute('/(admin)/people')).toBe(true);
	expect(isStaffRoute('/(door)/door')).toBe(true);
	expect(isStaffRoute('/(member)/me')).toBe(false);
	expect(offeredOn('/(admin)/people', 'zh-Hans')).toBe(false);
	expect(offeredOn('/(admin)/people', 'en')).toBe(true);
	expect(offeredOn('/(member)/me', 'zh-Hans')).toBe(true);
});

test('Indonesian dates follow the language and times keep the colon', () => {
	overwriteGetLocale(() => 'id');
	const christmas = '2026-12-25T02:30:00Z';
	expect(formatClock(christmas, 'Asia/Jakarta')).toBe('09:30');
	expect(serviceDay(christmas, 'Asia/Jakarta')).toBe('Jum, 25 Des');
	expect<string>(formatHistoryDate(new Date(2024, 10, 3, 9, 30), new Date(2024, 11, 1))).toContain(
		'09:30'
	);
});

test('a session that ends on a later day shows both days', () => {
	const zone = 'Asia/Jakarta';
	const friday = '2026-12-25T02:30:00Z';
	expect<string>(sessionTime(friday, '2026-12-25T04:00:00Z', zone)).toBe(
		'Fri 25 Dec · 09:30–11:00'
	);
	expect<string>(sessionTime(friday, '2026-12-27T04:00:00Z', zone)).toBe(
		'Fri 25 Dec · 09:30 – Sun 27 Dec · 11:00'
	);
});
