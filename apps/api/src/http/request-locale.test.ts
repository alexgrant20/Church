import { expect, test } from 'bun:test';
import { requestLocale } from './request-locale';

const ask = (language: string | null) =>
	new Request('http://localhost', {
		headers: language === null ? {} : { 'accept-language': language }
	});

test('the first known language of the request wins', () => {
	expect(requestLocale(ask('en-US,en;q=0.9'))).toBe('en');
	expect(requestLocale(ask('fr-FR, en;q=0.8, id;q=0.5'))).toBe('en');
	expect(requestLocale(ask('id;q=0.9'))).toBe('id');
	expect(requestLocale(ask('zh-TW'))).toBe('zh-Hant');
});

test('a missing or unreadable language counts as Indonesian', () => {
	for (const bad of [null, '', '*', ';;,', 'xx-yy']) expect(requestLocale(ask(bad))).toBe('id');
});
