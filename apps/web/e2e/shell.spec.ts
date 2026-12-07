import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { branchEmail, email, password } from './auth-account';
import { startAuthApi } from './auth-mail';
import { AUDIT_MATRIX, auditPage } from './style-audit';

type Cookies = Awaited<ReturnType<APIRequestContext['storageState']>>['cookies'];
let mail: Awaited<ReturnType<typeof startAuthApi>>;
let admin: APIRequestContext;
let branchCookies: Cookies;
let superCookies: Cookies;

async function signIn(request: APIRequestContext, recipient: string) {
	const login = await request.post('/api/auth/login', { data: { email: recipient, password } });
	expect(login.ok()).toBe(true);
	const verify = await request.post('/api/auth/login/verify', {
		data: { code: await mail.code(recipient) }
	});
	expect(verify.ok()).toBe(true);
	return (await request.storageState()).cookies;
}

test.beforeAll(async ({ playwright }) => {
	mail = await startAuthApi();
	admin = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
	branchCookies = await signIn(admin, branchEmail);
	superCookies = await signIn(admin, email);
});
test.afterAll(async () => {
	await admin?.dispose();
	await mail?.close();
});

async function openShell(page: Page, cookies: Cookies) {
	await page.context().addCookies(cookies);
	await page.goto('/people');
	await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
}

test('a single-branch admin sees only People and their branch', async ({ page }) => {
	await openShell(page, branchCookies);
	const nav = page.getByRole('navigation');
	await expect(nav.getByRole('link', { name: 'People' })).toHaveAttribute('aria-current', 'page');
	await expect(nav.getByRole('link')).toHaveCount(1);
	await expect(page.getByRole('combobox')).toHaveCount(0);
	await expect(page.getByText('Second branch', { exact: true })).toBeVisible();
	await expect(page.getByText('Branch staff', { exact: true })).toBeVisible();
});

test('a superadmin switches branches across pages and reloads the chosen scope', async ({
	page
}) => {
	await page.route('**/api/branches*', async (route) => {
		const url = new URL(route.request().url());
		url.searchParams.set('limit', '1');
		await route.continue({ url: url.href });
	});
	await openShell(page, superCookies);
	await expect(page.getByRole('link', { name: 'Branches' })).toHaveAttribute('href', '/branches');
	await expect(page.getByRole('link', { name: 'Staff' })).toHaveAttribute('href', '/staff');
	const branch = page.getByRole('combobox', { name: 'Branch' });
	await expect(branch).toHaveText('All branches');
	await branch.click();
	await expect(page.getByRole('option').first()).toHaveText('All branches');
	await page.getByRole('option', { name: 'Second branch' }).click();
	await expect(branch).toHaveText('Second branch');
	const { items } = await (await page.request.get('/api/branches')).json();
	const selected = items.find((item: { name: string }) => item.name === 'Second branch');
	expect(await page.evaluate(() => localStorage.getItem('grii-branch'))).toBe(selected.id);
	await page.reload();
	await expect(branch).toHaveText('Second branch');
	await branch.click();
	await page.getByRole('option', { name: 'All branches' }).click();
	await expect(branch).toHaveText('All branches');
	expect(await page.evaluate(() => localStorage.getItem('grii-branch'))).toBeNull();
});

test('a branch admin can switch assigned branches on a phone and loses a revoked scope', async ({
	page
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await openShell(page, branchCookies);
	const { personId } = await (await page.request.get('/api/auth/me')).json();
	const { items } = await (await admin.get('/api/branches')).json();
	const branch = items.find((item: { name: string }) => item.name === 'Test branch');
	const grant = await admin.post('/api/staff', {
		data: { personId, email: branchEmail, role: 'branch_admin', branchId: branch.id }
	});
	expect(grant.ok()).toBe(true);
	const role = await grant.json();
	const menu = page.getByRole('button', { name: 'Menu' });
	try {
		await page.reload();
		await menu.click();
		const switcher = page.getByRole('combobox', { name: 'Branch' });
		await switcher.click();
		await expect(page.getByRole('option')).toHaveCount(2);
		await expect(page.getByRole('option', { name: 'All branches' })).toHaveCount(0);
		await page.getByRole('option', { name: 'Test branch' }).click();
		await expect(switcher).toHaveText('Test branch');
		expect(await page.evaluate(() => localStorage.getItem('grii-branch'))).toBe(branch.id);
	} finally {
		expect((await admin.delete(`/api/staff/roles/${role.id}`)).ok()).toBe(true);
	}
	await page.reload();
	await menu.click();
	await expect(page.getByRole('combobox')).toHaveCount(0);
	await expect(page.getByText('Second branch', { exact: true })).toBeVisible();
	expect(await page.evaluate(() => localStorage.getItem('grii-branch'))).not.toBe(branch.id);
});

test('the layout guards direct visits and lets staff retry a failed session load', async ({
	page
}) => {
	await page.goto('/people');
	await expect(page).toHaveURL(/\/login$/);
	await page.context().addCookies(branchCookies);
	await page.route('**/api/auth/me', (route) => route.abort(), { times: 1 });
	await page.goto('/people');
	await expect(page.getByRole('heading', { name: 'People' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(page.getByRole('link', { name: 'People' })).toBeVisible();
});

for (const width of [375, 1099]) {
	test(`at ${width}px Escape closes the full-screen menu and restores focus`, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await openShell(page, superCookies);
		const menu = page.getByRole('button', { name: 'Menu' });
		await menu.click();
		const sheet = page.getByRole('dialog', { name: 'Menu' });
		await expect(sheet.getByRole('link', { name: 'Staff' })).toBeVisible();
		await expect(sheet.getByRole('button', { name: 'Sign out' })).toBeVisible();
		expect(await sheet.boundingBox()).toMatchObject({ x: 0, y: 0, width, height: 812 });
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(menu).toBeFocused();
	});
}

for (const { width, theme } of AUDIT_MATRIX) {
	test(`shell style audit at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		await openShell(page, superCookies);
		await expect(page.getByRole('button', { name: 'Dark' })).toBeVisible();
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
		if (width === 1280) await expect(page.getByRole('combobox')).toBeVisible();
		await page.screenshot({ path: test.info().outputPath('shell.png') });
		expect(await auditPage(page)).toEqual([]);
		if (width === 375) {
			await page.getByRole('button', { name: 'Menu' }).click();
			await expect(page.getByRole('dialog')).toBeVisible();
			await expect(page.getByRole('combobox')).toBeVisible();
			await page.screenshot({ path: test.info().outputPath('menu.png'), animations: 'disabled' });
		} else {
			await page.getByRole('button', { name: 'Account' }).click();
			await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
		}
		expect(await auditPage(page)).toEqual([]);
	});
}
