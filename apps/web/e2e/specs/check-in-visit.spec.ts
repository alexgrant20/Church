import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { familyEmail, seedPhase3 } from '../support/phase-3';
import { auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	await seedPhase3(request, mail);
});
test.afterAll(async () => mail?.close());

test('members can check in at another church and return to the last chosen church', async ({
	page
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await signIn(page.request, mail, familyEmail);
	await page.goto('/');
	const visit = page.getByRole('link', { name: 'At another church?' });
	await visit.click();
	await page.getByLabel('Search churches').fill('pondok');
	await page.getByRole('button', { name: 'GRII Pondok Indah', exact: true }).click();
	await expect(page).toHaveURL(/\/check-in\?branch=PI$/);
	await expect(page.getByRole('heading', { name: 'Pondok Indah Service' })).toBeVisible();
	await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(3);
	expect(await auditPage(page)).toEqual([]);
	await page.getByRole('button', { name: 'Check in', exact: true }).click();
	await expect(page.getByText('3 people checked in', { exact: true })).toBeVisible();
	await expect(page).toHaveURL(/\/$/);

	await page.route('**/api/check-in/PI/services', (route) => route.fulfill({ json: [] }));
	await visit.click();
	const first = page.getByRole('main').getByRole('list').getByRole('button').first();
	await expect(first).toHaveText('GRII Pondok Indah');
	await first.click();
	await expect(
		page.getByText('No service open for check-in at GRII Pondok Indah right now')
	).toBeVisible();
});
