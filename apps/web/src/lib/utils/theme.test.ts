import '../../../test/setup';
import { beforeEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function startPage(dark: boolean) {
	const media = Object.assign(new EventTarget(), { matches: dark });
	const script = readFileSync(new URL('../../../static/theme.js', import.meta.url), 'utf8');
	runInNewContext(script, { document, localStorage, matchMedia: () => media });
	return media;
}

beforeEach(() => {
	localStorage.clear();
	delete document.documentElement.dataset.theme;
});

test('a saved light theme overrides a dark OS at startup', () => {
	localStorage.setItem('grii-theme', 'light');
	startPage(true);
	expect(document.documentElement.dataset.theme).toBe('light');
});

test('without a valid choice the page follows the OS, including changes', () => {
	localStorage.setItem('grii-theme', 'invalid');
	const media = startPage(true);
	expect(document.documentElement.dataset.theme).toBe('dark');
	media.matches = false;
	media.dispatchEvent(new Event('change'));
	expect(document.documentElement.dataset.theme).toBe('light');
});

test('toggling updates the current theme, the page and the saved choice', async () => {
	const { theme } = await import('./theme.svelte');
	const media = startPage(false);
	expect(theme.current).toBe('light');
	theme.toggle();
	expect(theme.current).toBe('dark');
	expect(document.documentElement.dataset.theme).toBe('dark');
	expect(localStorage.getItem('grii-theme')).toBe('dark');
	theme.toggle();
	media.matches = true;
	media.dispatchEvent(new Event('change'));
	expect(theme.current).toBe('light');
	expect(document.documentElement.dataset.theme).toBe('light');
	expect(localStorage.getItem('grii-theme')).toBe('light');
});
