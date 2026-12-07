import { expect, test, type Page } from '@playwright/test';
import { branchEmail } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let staffCookies: typeof cookies;
let branchId: string;
const name = 'Gereja Reformed Injili Indonesia Serpong';

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	cookies = await signIn(request, mail);
	const branches = await (await request.get('/api/branches')).json();
	branchId = branches.items[0].id;
	staffCookies = await signIn(request, mail, branchEmail);
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ context }) => context.addCookies(cookies));

async function fillBranch(page: Page, code: string) {
	await page.getByLabel('Code', { exact: true }).fill(code);
	await page.getByLabel('Name', { exact: true }).fill(name);
	await page.getByLabel('Address', { exact: true }).fill('12 Test Street');
	await page.getByLabel('City', { exact: true }).fill('Serpong');
	await page.getByRole('combobox', { name: 'Time zone' }).click();
	const zones = await page.getByRole('option').allTextContents();
	const rest = zones.findIndex((zone) => !zone.trim().startsWith('Asia/'));
	expect(rest).toBeGreaterThan(0);
	expect(zones.slice(rest).some((zone) => zone.trim().startsWith('Asia/'))).toBe(false);
	await page.getByRole('option', { name: 'Asia/Jakarta', exact: true }).click();
}

test('lowercase codes fail in the browser and duplicate codes identify the field', async ({
	page
}) => {
	let creates = 0;
	page.on('request', (req) => {
		if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/branches') creates++;
	});
	await page.goto('/branches/new');
	await fillBranch(page, 'jkt');
	const code = page.getByLabel('Code', { exact: true });
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(code).toHaveAccessibleDescription(/Use 2 to 8 uppercase letters/);
	await expect(code).toBeFocused();
	expect(creates).toBe(0);
	await code.fill('JKT');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(code).toHaveAccessibleDescription(/This branch code is already in use/);
	await expect(code).toBeFocused();
	expect(creates).toBe(1);
});

test('branch admins see the not-found block on every branch screen', async ({ page, context }) => {
	await context.addCookies(staffCookies);
	for (const path of ['/branches', '/branches/new', '/branches/' + branchId]) {
		await page.goto(path);
		await expect(page.getByRole('alert')).toHaveText('The page could not be found.');
		await expect(page.getByRole('link', { name: 'Back to people' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
		await expect(page.getByLabel('Code', { exact: true })).toHaveCount(0);
	}
});

test('a created branch opens from the list and keeps its permanent code', async ({ page }) => {
	await page.goto('/branches');
	await page.getByRole('link', { name: 'Add branch' }).click();
	await fillBranch(page, 'SRP');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page).toHaveURL(/\/branches$/);
	const row = page.getByRole('row').filter({ hasText: name });
	await expect(row).toContainText('SRP');
	await expect(row).toContainText('Serpong');
	await expect(row).toContainText('Asia/Jakarta');
	await page.getByRole('combobox', { name: 'Branch', exact: true }).click();
	await expect(page.getByRole('option', { name, exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	await row.getByRole('link', { name }).click();
	await expect(page.getByLabel('Code', { exact: true })).toHaveValue('SRP');
	await page.reload();
	await expect(page.getByLabel('Code', { exact: true })).toHaveAttribute('readonly', '');
	await expect(page.getByLabel('Address')).toHaveValue('12 Test Street');
});

test('a conflict preserves the draft, reloads the latest branch and allows another save', async ({
	page,
	context
}) => {
	const url = '/branches/' + branchId;
	const second = await context.newPage();
	let version: string;
	await second.route('**/api' + url, async (route) => {
		if (route.request().method() !== 'GET') return route.continue();
		const response = await route.fetch();
		const branch = await response.json();
		version = branch.updatedAt.replace(/Z$/, '+00:00');
		await route.fulfill({ json: { ...branch, updatedAt: version } });
	});
	await Promise.all([page.goto(url), second.goto(url)]);
	await page.getByLabel('City').fill('Bandung');
	await second.getByLabel('City').fill('Depok');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page).toHaveURL(/\/branches$/);
	const patch = second.waitForRequest((request) => request.method() === 'PATCH');
	await second.getByRole('button', { name: 'Save', exact: true }).click();
	expect((await patch).postDataJSON().updatedAt).toBe(version!);
	await expect(second.getByRole('alert')).toContainText('This branch was changed by someone else');
	await expect(second.getByLabel('City')).toHaveValue('Depok');
	await second.getByRole('button', { name: 'Reload' }).click();
	await expect(second.getByLabel('City')).toHaveValue('Bandung');
	await second.getByLabel('City').fill('Depok');
	await second.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(second.getByRole('row').filter({ hasText: 'Test branch' })).toContainText('Depok');
});

test('the list retries a failed load and offers creation when empty', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	const url = /\/api\/branches\/?(?:\?.*)?$/;
	await page.route(url, (route) => route.fulfill({ status: 503, json: {} }));
	await page.goto('/branches');
	const main = page.getByRole('main');
	await expect(main.getByRole('alert')).toHaveText('Branches could not be loaded.');
	await page.unroute(url);
	await page.route(url, (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
	await main.getByRole('button', { name: 'Retry' }).click();
	await expect(main.getByText('No branches have been added yet.')).toBeVisible();
	await expect(main.getByRole('link', { name: 'Add branch' }).last()).toHaveAttribute(
		'href',
		'/branches/new'
	);
});

for (const { width, theme } of AUDIT_MATRIX) {
	test(`branch screens at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		await page.goto('/branches');
		await expect(page.getByRole('link', { name: 'Test branch' })).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		for (const path of ['new', branchId]) {
			await page.goto('/branches/' + path);
			await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
			expect(await auditPage(page)).toEqual([]);
		}
		await page.screenshot({ path: test.info().outputPath('branch-edit.png') });
	});
}
