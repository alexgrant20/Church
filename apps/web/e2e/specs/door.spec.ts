import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { phase3Family, seedPhase3, usherLogin } from '../support/phase-3';
import { auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let topId: string;
let serviceId: string;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const { kg, kgService } = await seedPhase3(request, mail);
	serviceId = kgService;
	const [top] = await phase3Family(request, kg, [
		'Aaron Wijaya',
		'Betty Wijaya',
		'Celia Wijaya',
		'David Wijaya'
	]);
	topId = top.id;
	await phase3Family(request, kg, ['Aaa Wijk']);
});
test.afterAll(async () => mail?.close());

test('a phone usher can check in a family, correct counts and safely retry failures', async ({
	page,
	request
}) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.clock.install();
	await signIn(request, mail);
	await usherLogin(page, mail);
	await expect(page).toHaveURL(/\/door$/);
	await expect(page.getByRole('navigation')).toHaveCount(0);
	await page.goto('/people');
	await expect(page.getByText('The page could not be found.')).toBeVisible();
	await page.goto('/door');
	await page.getByRole('button', { name: /Kelapa Gading Service/ }).click();
	await expect(page).toHaveURL(new RegExp('/door\\?serviceId=' + serviceId));
	const search = page.getByLabel('Search by name or Member ID');
	await search.fill('wija');
	await expect(page.locator('[aria-live="polite"]').getByText('7 results')).toBeVisible();
	await search.press('Enter');
	await expect(page.getByText('Checked in 1', { exact: true })).toBeVisible();
	await expect(search).toHaveValue('');
	await expect(search).toBeFocused();
	await search.fill('wija');
	const row = page.getByRole('listitem').filter({ hasText: 'Aaron Wijaya' });
	const family = row.getByRole('button', { name: 'Family (4)' });
	await family.click();
	await expect(page.getByText('Checked in 4', { exact: true })).toBeVisible();
	await expect(family).toBeFocused();
	const walkIns = page.getByRole('region', { name: 'Walk-ins' });
	for (const action of ['Add walk-in', 'Add walk-in', 'Remove walk-in']) {
		const response = page.waitForResponse('**/walk-ins');
		await walkIns.getByRole('button', { name: action }).click();
		await response;
	}
	await expect(walkIns.getByText('1', { exact: true })).toBeVisible();
	await row.getByRole('button', { name: 'Undo', exact: true }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Undo', exact: true }).click();
	await expect(page.getByText('Checked in 3', { exact: true })).toBeVisible();
	await page.route('**/door/attendances', (route) => route.abort(), { times: 1 });
	await row.getByRole('button', { name: 'Check in', exact: true }).click();
	await expect(row.getByRole('alert')).toHaveText('Not saved, try again.');
	await expect(page.getByText('Checked in 3', { exact: true })).toBeVisible();

	await search.fill('wij');
	await expect(page.getByRole('listitem').first()).toContainText('Aaa Wijk');
	const delayed = Promise.withResolvers<void>();
	await page.route(
		(url) => url.pathname.endsWith('/door/people') && url.searchParams.get('q') === 'wijaya',
		async (route) => {
			await delayed.promise;
			await route.continue();
		}
	);
	const submitted = page.waitForRequest(
		(request) => request.method() === 'POST' && request.url().endsWith('/door/attendances')
	);
	await search.fill('wijaya');
	await search.press('Enter');
	delayed.resolve();
	expect((await submitted).postDataJSON().personIds).toEqual([topId]);
	await expect(page.getByText('Checked in 4', { exact: true })).toBeVisible();
	await expect(search).toBeFocused();

	await search.fill('wija');
	await expect(row).toBeVisible();
	expect(await auditPage(page)).toEqual([]);
	const tooShort = await page
		.getByRole('button')
		.evaluateAll((buttons) =>
			buttons
				.filter((button) => button.getBoundingClientRect().height < 48)
				.map((button) => button.textContent)
		);
	expect(tooShort).toEqual([]);
	const refreshed = page.waitForResponse('**/counts');
	await page.clock.fastForward(15_000);
	await refreshed;

	const externalUndo = await request.delete('/api/services/' + serviceId + '/attendance', {
		data: { personId: topId }
	});
	expect(externalUndo.ok(), await externalUndo.text()).toBe(true);
	await search.fill('Aaron');
	await expect(row.getByRole('button', { name: 'Check in', exact: true })).toBeVisible();
});

test('leaving the service cancels an Enter that is waiting for search results', async ({
	page
}) => {
	await usherLogin(page, mail);
	await page.getByRole('button', { name: /Kelapa Gading Service/ }).click();
	const search = page.getByLabel('Search by name or Member ID');
	const endpoint = '/api/door/services/' + serviceId + '/counts';
	const before = await (await page.request.get(endpoint)).json();
	const abandoned = Promise.withResolvers<void>();
	await page.route(
		(url) => url.pathname.endsWith('/door/people') && url.searchParams.get('q') === 'Aaa',
		async (route) => {
			await abandoned.promise;
			await route.continue();
		}
	);
	const queued = page.waitForRequest((req) => new URL(req.url()).searchParams.get('q') === 'Aaa');
	await search.fill('Aaa');
	await search.press('Enter');
	await queued;
	await page.getByRole('link', { name: 'Choose a service' }).click();
	await expect(page).toHaveURL(/\/door$/);
	const reply = page.waitForResponse((res) => new URL(res.url()).searchParams.get('q') === 'Aaa');
	abandoned.resolve();
	await reply;
	await page.getByRole('button', { name: /Kelapa Gading Service/ }).click();
	await expect(page.getByText('Checked in ' + before.now, { exact: true })).toBeVisible();
	expect(await (await page.request.get(endpoint)).json()).toEqual(before);
});
