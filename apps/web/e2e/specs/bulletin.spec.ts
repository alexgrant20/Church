import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { branchId, seedAnnouncement, seedService } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const branch = await branchId(request);
	await seedService(request, branch, { name: 'Worship this week', days: 0 });
	await seedService(request, branch, {
		name: 'Recent worship',
		days: -2,
		sermon: {
			title: 'A recent sermon',
			body: 'Receive the promise of peace.'
		}
	});
	await seedAnnouncement(request, branch, 'Choir rehearsal');
});

test.afterAll(async () => {
	await mail?.close();
});

test('the bulletin shows current services and announcements and prints without the shell in dark mode', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 812 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await page.addInitScript(() => {
		window.print = () => {
			document.body.dataset.printRequested = 'true';
		};
	});
	const [bulletin] = await Promise.all([
		page.waitForResponse((response) =>
			response.url().endsWith('/api/public/branches/JKT/bulletin')
		),
		page.goto('/bulletin/JKT')
	]);
	for (const name of ['Worship this week', 'Choir rehearsal', 'A recent sermon']) {
		await expect(page.getByRole('heading', { name })).toBeVisible();
	}
	const { week } = await bulletin.json();
	const label = new Intl.DateTimeFormat('en-GB', {
		weekday: 'short',
		day: 'numeric',
		month: 'short',
		year: 'numeric',
		timeZone: 'UTC'
	}).formatRange(new Date(week.from), new Date(week.to));
	await expect(page.getByText(label, { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Print' }).click();
	await expect(page.locator('body')).toHaveAttribute('data-print-requested', 'true');
	await page.emulateMedia({ media: 'print' });
	await expect(page.locator('body')).toHaveCSS('color', 'rgb(0, 0, 0)');
	await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
	await expect(
		page.getByRole('navigation', { name: 'Member navigation', includeHidden: true })
	).toBeHidden();
	await expect(page.getByRole('button')).toHaveCount(0);
	await expect(page.getByText('Recent sermon summaries')).toBeHidden();
	await expect(page.getByRole('heading', { name: 'Choir rehearsal' })).toBeVisible();
});

test('a church with no bulletin content shows an empty state', async ({ page }) => {
	await page.goto('/bulletin/SBY');
	await expect(page.getByText('No services published yet for this week.')).toBeVisible();
	await expect(page.getByText('No announcements this week.')).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('an unknown bulletin shows the not found state and leaves the guest choice alone', async ({
	page
}) => {
	await page.addInitScript(() => localStorage.setItem('grii.branch', 'JKT'));
	await page.goto('/bulletin/UNKNOWN');
	await expect(page.getByText('The page could not be found.')).toBeVisible();
	expect(await page.evaluate(() => localStorage.getItem('grii.branch'))).toBe('JKT');
});
