import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';

test('ESLint rejects raw route controls and native date inputs', async () => {
	const { stdout, exited } = Bun.spawn(
		['bun', 'x', 'eslint', 'eslint-fixtures/raw-button.svelte'],
		{
			cwd: fileURLToPath(new URL('../../', import.meta.url)),
			stdout: 'pipe'
		}
	);
	const diagnostics = await new Response(stdout).text();
	expect(await exited).toBe(1);
	expect(diagnostics).toContain('Use a component from $lib/components');
	expect(diagnostics).toContain('svelte/no-restricted-html-elements');
	expect(diagnostics).toContain('Native date, file, and number inputs are forbidden');
}, 30_000);
