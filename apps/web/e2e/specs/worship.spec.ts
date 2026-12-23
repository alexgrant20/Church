import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { branchId, seedService } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let draft: string;
let summary: string;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const branch = await branchId(request);
	await seedService(request, branch, { name: 'Later service', days: 3 });
	await seedService(request, branch, { name: 'Earlier service', days: 1 });
	draft = await seedService(request, branch, { name: 'Unpublished service', days: 2, draft: true });
	await seedService(request, branch, { name: 'Past service without summary', days: -2 });
	summary = await seedService(request, branch, {
		name: 'Past worship',
		days: -1,
		sermon: {
			title: 'The promise of peace',
			body:
				'Christ gives peace to a troubled people.\n\n'.repeat(100) +
				'[A long link](https://example.test/' +
				'w'.repeat(130) +
				')\n\nThe final paragraph.'
		}
	});
});

test.afterAll(async () => {
	await mail?.close();
});

test('Worship scrolls through published services in order and lists past summaries', async ({
	page
}) => {
	await page.addInitScript(() => localStorage.setItem('grii.branch', 'JKT'));
	await page.route('**/api/public/branches/JKT/services?**', async (route) => {
		const url = new URL(route.request().url());
		url.searchParams.set('limit', '1');
		await route.fulfill({ response: await route.fetch({ url: url.href }) });
	});
	await page.goto('/worship');
	const upcoming = page.getByRole('region', { name: 'Upcoming' });
	await expect(upcoming.getByRole('heading', { name: 'Earlier service' })).toBeVisible();
	await upcoming.scrollIntoViewIfNeeded();
	await expect(upcoming.getByRole('heading', { level: 3 })).toHaveText([
		'Earlier service',
		'Later service'
	]);
	await expect(page.getByText('Unpublished service')).toHaveCount(0);
	await expect(page.getByText('Past service without summary')).toHaveCount(0);
	await expect(page.getByText('The promise of peace')).toBeVisible();
});

test('a long summary fits a phone at double text size and clears the bottom bar', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 812 });
	await page.goto('/worship/' + summary);
	await expect(page.getByRole('heading', { name: 'The promise of peace' })).toBeVisible();
	await page.addStyleTag({ content: 'html { font-size: 200%; }' });
	const last = page.getByText('The final paragraph.');
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	await expect(last).toBeInViewport();
	const bar = page.getByRole('navigation', { name: 'Member navigation' });
	expect((await last.boundingBox())!.y + (await last.boundingBox())!.height).toBeLessThanOrEqual(
		(await bar.boundingBox())!.y
	);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('a sermon link can be copied and the print layout contains the summary alone', async ({
	page
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'share', { value: undefined });
		Object.defineProperty(navigator, 'clipboard', {
			value: {
				writeText: async (text: string) => {
					document.body.dataset.copied = text;
				}
			}
		});
	});
	await page.goto('/worship/' + summary);
	await page.getByRole('button', { name: 'Share' }).click();
	await expect(page.getByText('Link copied')).toBeVisible();
	await expect(page.locator('body')).toHaveAttribute('data-copied', page.url());
	await page.emulateMedia({ media: 'print' });
	await expect(page.getByRole('heading', { name: 'The promise of peace' })).toBeVisible();
	await expect(page.getByText('The final paragraph.')).toBeVisible();
	await expect(page.getByRole('button')).toHaveCount(0);
	await expect(page.getByRole('navigation')).toHaveCount(0);
	await expect(page.locator('[data-print-content]')).toHaveCSS('column-count', '2');
});

test('a damaged link says the page is missing and offers no retry', async ({ page }) => {
	for (const [path, text] of [
		['/worship/abc', 'The page could not be found.'],
		['/events/abc', 'This event was not found.'],
		['/events/abc/book', 'This event was not found.']
	]) {
		await page.goto(path);
		await expect(page.getByText(text)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
	}
});

test('a draft service shows the not found state', async ({ page }) => {
	await page.goto('/worship/' + draft);
	await expect(page.getByText('The page could not be found.')).toBeVisible();
});
