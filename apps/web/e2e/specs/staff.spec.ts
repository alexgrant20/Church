import { expect, test, type Page } from '@playwright/test';
import { branchEmail, password } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedPeople } from '../support/people-list-fixture';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let branchCookies: typeof cookies;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	cookies = await signIn(request, mail);
	await seedPeople(request);
	branchCookies = await signIn(request, mail, branchEmail);
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ context }) => context.addCookies(cookies));

async function openGrant(page: Page) {
	await page.goto('/staff');
	const grant = page.getByRole('button', { name: 'Grant role', exact: true });
	await expect(grant).toBeVisible();
	await grant.focus();
	await page.keyboard.press('Enter');
	return page.getByRole('dialog', { name: 'Grant role' });
}

test('a keyboard-picked person gains branch access and keeps only a member login without roles', async ({
	page,
	request
}) => {
	const dialog = await openGrant(page);
	const picker = dialog.getByRole('combobox', { name: 'Person', exact: true });
	await expect(picker).toBeFocused();
	await page.keyboard.type('Santoso');
	await expect(page.getByRole('option', { name: /Budi Santoso/ })).toBeVisible();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await expect(picker).toHaveValue('Budi Santoso');
	await page.keyboard.press('Tab');
	const email = 'budi@example.test';
	await expect(dialog.getByLabel('Login email')).toBeFocused();
	await page.keyboard.type(email);
	await dialog.getByRole('radio', { name: 'Branch admin' }).check();
	await dialog.getByRole('combobox', { name: 'Branch', exact: true }).click();
	await page.getByRole('option', { name: 'Test branch', exact: true }).click();
	await dialog.getByRole('button', { name: 'Grant role' }).click();
	const row = page.getByRole('row').filter({ hasText: email });
	await expect(row).toContainText('Budi Santoso');
	await expect(row.getByText('Branch admin · JKT', { exact: true })).toBeVisible();

	expect((await request.post('/api/auth/password', { data: { email } })).ok()).toBe(true);
	const code = await mail.code(email);
	expect((await request.post('/api/auth/password/verify', { data: { code, password } })).ok()).toBe(
		true
	);
	await signIn(request, mail, email);
	await row.getByRole('button', { name: /Branch admin · JKT/ }).click();
	await page.getByRole('menuitem', { name: 'Remove role' }).click();
	const confirm = page.getByRole('alertdialog');
	await expect(confirm).toHaveAccessibleName(/Branch admin · JKT.*Budi Santoso/);
	await confirm.getByRole('button', { name: 'Remove role' }).click();
	await expect(row).toHaveCount(0);
	await expect(page.getByRole('row').filter({ hasText: branchEmail })).toBeVisible();
	// The login stays as a member login; staff screens are closed to it.
	const me = await request.get('/api/auth/me');
	expect(await me.json()).toMatchObject({ roles: [] });
	expect((await request.get('/api/people')).status()).toBe(403);
});

test('picker searches after 250ms and pages matching people on scroll', async ({ page }) => {
	await page.clock.install();
	const dialog = await openGrant(page);
	const picker = dialog.getByRole('combobox', { name: 'Person', exact: true });
	await page.clock.pauseAt(new Date(Date.now() + 1000));
	const queries: URLSearchParams[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (url.pathname === '/api/people' && url.searchParams.get('q')) queries.push(url.searchParams);
	});
	await picker.fill('Per');
	await page.clock.runFor(200);
	await picker.fill('Person');
	await page.clock.runFor(249);
	expect(queries).toHaveLength(0);
	await page.clock.runFor(1);
	const options = page.getByRole('option');
	await expect(options).toHaveCount(50);
	expect(queries.map((q) => q.get('q'))).toEqual(['Person']);
	await options.last().scrollIntoViewIfNeeded();
	await expect(options).toHaveCount(100);
	expect(queries[1].get('cursor')).toBeTruthy();
});

test('branch administrators see the not-found block without requesting staff', async ({
	page,
	context
}) => {
	await context.addCookies(branchCookies);
	let loads = 0;
	page.on('request', (request) => {
		if (new URL(request.url()).pathname === '/api/staff') loads++;
	});
	await page.goto('/staff');
	await expect(page.getByRole('alert')).toHaveText('The page could not be found.');
	await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
	expect(loads).toBe(0);
});

test('grant validates the selected person and existing role', async ({ page }) => {
	const dialog = await openGrant(page);
	const submit = dialog.getByRole('button', { name: 'Grant role' });
	await submit.click();
	const picker = dialog.getByRole('combobox', { name: 'Person', exact: true });
	await expect(picker).toBeFocused();
	await expect(picker).toHaveAccessibleDescription('Choose a person from the register.');
	await picker.fill('Branch staff');
	await page.getByRole('option', { name: /Branch staff/ }).click();
	await expect(dialog.getByLabel('Login email')).toHaveValue(branchEmail);
	await dialog.getByRole('combobox', { name: 'Branch', exact: true }).click();
	await page.getByRole('option', { name: 'Second branch' }).click();
	await submit.click();
	await expect(dialog.getByRole('radiogroup')).toHaveAccessibleDescription(
		'This person already holds this role.'
	);
	await dialog.getByRole('radio', { name: 'Superadmin' }).check();
	await expect(dialog.getByRole('combobox', { name: 'Branch', exact: true })).toHaveCount(0);
	await submit.click();
	const row = page.getByRole('row').filter({ hasText: branchEmail });
	await expect(row.getByText('Superadmin', { exact: true })).toBeVisible();
	await expect(row.getByText('Branch admin · SBY', { exact: true })).toBeVisible();
	await row.getByRole('button', { name: /Superadmin/ }).click();
	await page.getByRole('menuitem', { name: 'Remove role' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Remove role' }).click();
	await expect(row.getByText('Superadmin', { exact: true })).toHaveCount(0);
	await expect(row.getByText('Branch admin · SBY', { exact: true })).toBeVisible();
});

test('a failed staff list retries and a missing role has no retry action', async ({ page }) => {
	await page.route(/\/api\/staff\?/, (route) => route.fulfill({ status: 503, json: {} }), {
		times: 1
	});
	await page.goto('/staff');
	await expect(page.getByRole('alert')).toHaveText('Staff could not be loaded.');
	await page.getByRole('button', { name: 'Retry' }).click();
	const row = page.getByRole('row').filter({ hasText: branchEmail });
	await row.getByRole('button', { name: /Branch admin/ }).click();
	await page.getByRole('menuitem', { name: 'Remove role' }).click();
	await page.route('**/api/staff/roles/*', (route) =>
		route.fulfill({ status: 404, json: { code: 'error_not_found' } })
	);
	const confirm = page.getByRole('alertdialog');
	await confirm.getByRole('button', { name: 'Remove role' }).click();
	await expect(confirm.getByRole('alert')).toHaveText('The role could not be found.');
	await expect(confirm.getByRole('button', { name: 'Retry' })).toHaveCount(0);
	await confirm.getByRole('button', { name: 'Cancel' }).click();
	await expect(row.getByRole('button')).toBeFocused();
});

for (const { width, theme } of AUDIT_MATRIX) {
	test(`staff and open grant form at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
		await page.goto('/staff');
		await expect(page.getByRole('row').filter({ hasText: branchEmail })).toContainText(
			'Branch admin · SBY'
		);
		expect(await auditPage(page)).toEqual([]);
		await page.screenshot({ path: test.info().outputPath('staff.png') });
		await page.getByRole('button', { name: 'Grant role' }).click();
		const dialog = page.getByRole('dialog', { name: 'Grant role' });
		await expect(dialog.getByLabel('Login email')).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await page.screenshot({ path: test.info().outputPath('grant.png') });
		if (width === 375) await dialog.getByRole('button', { name: 'Person', exact: true }).click();
		const picker = page.getByRole('combobox', { name: 'Person', exact: true });
		await picker.fill('Santoso');
		const option = page.getByRole('option', { name: /Budi Santoso/ });
		await expect(option).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await option.click();
		await expect(dialog.getByLabel('Login email')).toBeVisible();
		if (width === 375)
			await expect(dialog.getByRole('button', { name: 'Person', exact: true })).toHaveText(
				/Budi Santoso/
			);
	});
}

test('a person with an email on record grants with that email, read-only', async ({ page }) => {
	const dialog = await openGrant(page);
	await expect(dialog.getByRole('combobox', { name: 'Person', exact: true })).toBeFocused();
	await page.keyboard.type('Branch staff');
	await page.getByRole('option', { name: /Branch staff/ }).click();
	const login = dialog.getByLabel('Login email');
	await expect(login).toHaveValue(branchEmail);
	await expect(login).toHaveAttribute('readonly', '');
});
