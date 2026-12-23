import { expect, test } from 'bun:test';
import { locales, pickLocale, type Locale } from './locale';

test.each<[string[], Locale]>([
	[['id-ID', 'en'], 'id'],
	[['in'], 'id'],
	[['fr', 'en-US'], 'en'],
	[['zh-TW'], 'zh-Hant'],
	[['zh-HK'], 'zh-Hant'],
	[['zh-Hant-MO'], 'zh-Hant'],
	[['zh'], 'zh-Hans'],
	[['zh-CN'], 'zh-Hans'],
	[['zh-Hans-HK'], 'zh-Hans'],
	[['fr'], 'id'],
	[[], 'id']
])('a phone set to %p starts in %s', (preferred, expected) => {
	expect(pickLocale(preferred, locales)).toBe(expected);
});

test('a language that is not offered is skipped', () => {
	expect(pickLocale(['zh-TW', 'en'], ['id', 'en'])).toBe('en');
	expect(pickLocale(['zh-TW'], ['id', 'en'])).toBe('id');
});
