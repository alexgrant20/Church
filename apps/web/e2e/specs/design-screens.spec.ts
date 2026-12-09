import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { auditPage } from '../support/style-audit';

const screens = [
	'member-home',
	'guest-home',
	'worship',
	'me',
	'bulletin',
	'summary',
	'planning-grid',
	'sermon-editor',
	'my-services'
] as const;
const output = fileURLToPath(new URL('../../../../docs/design/phase-2/', import.meta.url));
const saveDesigns = process.env.SAVE_PHASE_2_DESIGNS === '1';

test('the gallery links to all nine anchored previews', async ({ page }) => {
	await page.goto('/styleguide/screens');
	for (const screen of screens) {
		await expect(page.locator(`section#${screen}`)).toBeVisible();
		await expect(page.locator(`a[href="#${screen}"]`)).toBeVisible();
	}
});

for (const width of [390, 1280]) {
	for (const theme of ['light', 'dark'] as const) {
		test(`every phase 2 preview passes the style audit at ${width}px in ${theme}`, async ({
			page
		}) => {
			test.setTimeout(120_000);
			await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
			for (const screen of screens) {
				await page.setViewportSize({ width, height: 900 });
				await page.goto(`/styleguide/screens?screen=${screen}#${screen}`);
				await expect(page.locator(`section#${screen}`)).toBeVisible();
				await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
				expect(await auditPage(page), screen).toEqual([]);
				if (saveDesigns && theme === 'light') {
					await mkdir(output, { recursive: true });
					await page.evaluate(() => document.fonts.ready);
					// Capture fixed sheets and sticky footers at the full document height.
					const height = await page.evaluate(() => document.documentElement.scrollHeight);
					await page.setViewportSize({ width, height });
					await page.evaluate(() => window.scrollTo(0, 0));
					await page.screenshot({
						path: `${output}${screen}-${width}.png`,
						fullPage: true,
						animations: 'disabled'
					});
				}
			}
		});
	}
}

for (const screen of ['bulletin', 'summary'] as const) {
	test(`${screen} prints in black and white without navigation in dark theme`, async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.goto(`/styleguide/screens?screen=${screen}&stress=1`);
		const root = page.locator(`section#${screen}`);
		await expect(root.locator('[data-print-content]')).toBeVisible();
		await expect(root.locator('.print-only')).toBeHidden();
		await page.emulateMedia({ media: 'print' });
		const content = root.locator('[data-print-content]');
		await expect(content).toHaveCSS('color', 'rgb(0, 0, 0)');
		await expect(content).toHaveCSS('background-color', 'rgb(255, 255, 255)');
		await expect(content).toHaveCSS('column-count', '2');
		await expect(root.locator('.print-only')).toBeVisible();
		expect(await page.locator('[data-no-print]:visible').count()).toBe(0);
		if (screen !== 'bulletin') return;
		const items = content.locator('[data-print-item]');
		await expect(items).toHaveCount(32);
		const breaks = await items.evaluateAll((elements) =>
			elements.map((element) => getComputedStyle(element).breakInside)
		);
		expect(breaks).toEqual(Array(32).fill('avoid'));
		if (saveDesigns) {
			await mkdir(output, { recursive: true });
			await page.evaluate(() => document.fonts.ready);
			await page.pdf({
				path: `${output}bulletin-print.pdf`,
				preferCSSPageSize: true,
				printBackground: true
			});
		}
	});
}
