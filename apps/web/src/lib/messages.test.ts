import { expect, test } from 'bun:test';
import { Glob } from 'bun';
import en from '../../messages/en.json';
import id from '../../messages/id.json';

type Messages = Record<string, unknown>;
// Person records hold these keys, so no source file names them.
const fromRecords = ['male', 'female', 'head', 'spouse', 'child', 'other', 'nik', 'passport'];
const src = new URL('..', import.meta.url).pathname;

async function usedInApp() {
	const used = new Set(fromRecords);
	for (const file of new Glob('**/*.{svelte,ts}').scanSync(src)) {
		if (/paraglide|styleguide|\.test\./.test(file)) continue;
		for (const [, key] of (await Bun.file(src + file).text()).matchAll(/\bm\.(\w+)/g))
			used.add(key);
	}
	return Object.keys(en).filter((key) => used.has(key) || key.startsWith('error_'));
}

const placeholders = (message: unknown) => {
	const text =
		typeof message === 'string'
			? message
			: JSON.stringify((message as { match: object }[]).map(({ match }) => match));
	return [...new Set(text?.match(/\{\w+\}/g))].sort();
};

test('Indonesian has every text the app shows and nothing unknown', async () => {
	const used = await usedInApp();
	expect(used.length).toBeGreaterThan(700);
	expect(used.filter((key) => !(id as Messages)[key])).toEqual([]);
	expect(Object.keys(id).filter((key) => !(key in en))).toEqual([]);
});

test('Indonesian texts keep the placeholders of the English ones', () => {
	const wrong = Object.entries(id as Messages).filter(
		([key, text]) => String(placeholders(text)) !== String(placeholders((en as Messages)[key]))
	);
	expect(wrong.map(([key]) => key)).toEqual([]);
});
