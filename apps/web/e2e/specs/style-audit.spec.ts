import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

test('the audit reports a raw button with browser defaults', async ({ page }) => {
	await page.setContent('<button id="raw">Save</button>');

	const problems = await auditPage(page);
	for (const rule of ['font-family', 'appearance', 'background-color', 'focus ring']) {
		expect(problems).toContainEqual(expect.stringContaining(`button#raw: ${rule}`));
	}
});

for (const { theme, width } of AUDIT_MATRIX) {
	test.describe(`styleguide at ${width}px in ${theme} mode`, () => {
		test.use({ colorScheme: theme, viewport: { width, height: 812 } });

		test('has no style audit findings', async ({ page }) => {
			await page.goto('/styleguide');
			await expect(page.getByRole('heading', { name: 'Component styleguide' })).toBeVisible();
			await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
			await page.evaluate(() => document.fonts.ready);

			// Capture the default preview before checking focus moves through the tabs.
			if (width === 1280 || theme === 'light') {
				await page.screenshot({
					path: join(import.meta.dirname, '..', 'screens', `styleguide-${width}-${theme}.png`),
					fullPage: true
				});
			}
			expect(await auditPage(page)).toEqual([]);
		});
	});
}
