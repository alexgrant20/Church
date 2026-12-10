import { expect, test, type Page } from '@playwright/test';
import { email, password } from '../support/auth-account';
import { readCode, startAuthApi } from '../support/auth-mail';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

async function credentials(page: Page, secret: string) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password', { exact: true }).fill(secret);
	await page.getByRole('button', { name: 'Continue' }).click();
}

test.describe('staff authentication', () => {
	let mail: Awaited<ReturnType<typeof startAuthApi>>;
	test.beforeAll(async () => {
		mail = await startAuthApi();
	});
	test.afterAll(async () => {
		await mail?.close();
	});

	test('wrong password stays on login and shows the credentials error', async ({ page }) => {
		await credentials(page, 'incorrect');
		await expect(page.getByRole('alert')).toHaveText('The email or password is incorrect.');
		await expect(page).toHaveURL(/\/login$/);
	});

	test('staff can resend a code, sign in and detect a logout in another tab', async ({
		page,
		context
	}) => {
		await page.clock.install();
		await credentials(page, password);
		await expect(page).toHaveURL(/\/login\/verify$/);
		await readCode(mail);
		const resend = page.getByText('Resend code', { exact: true });
		await expect(resend).toBeHidden();
		await page.clock.fastForward(60_000);
		await resend.click();
		await page.getByLabel('Email code').fill(await readCode(mail));
		await page.getByRole('button', { name: 'Sign in' }).click();
		await expect(page).toHaveURL(/\/people$/);
		const second = await context.newPage();
		await second.goto('/people');
		await second.getByRole('button', { name: 'Sign out' }).click();
		await expect(second).toHaveURL(/\/login$/);
		await page.getByRole('button', { name: 'Sign out' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.getByText('You have been signed out. Please sign in again.')).toBeVisible();
	});

	test('a password code survives a reload and a short password can be corrected', async ({
		page
	}) => {
		await page.goto('/login');
		await page.getByRole('link', { name: 'Set or reset password' }).click();
		await expect(page).toHaveURL(/\/password$/);
		await page.getByLabel('Email').fill(email);
		await page.getByRole('button', { name: 'Send code' }).click();
		await expect(page).toHaveURL(/\/password\/verify$/);
		await page.reload();
		await page.getByLabel('Email code').fill(await readCode(mail));
		const field = page.getByLabel('New password', { exact: true });
		await field.fill('short');
		await page.getByRole('button', { name: 'Set password' }).click();
		await expect(field).toHaveAttribute('aria-invalid', 'true');
		await field.fill(password + ' changed');
		await page.getByRole('button', { name: 'Set password' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await credentials(page, password + ' changed');
		await expect(page).toHaveURL(/\/login\/verify$/);
		await page.getByLabel('Email code').fill(await readCode(mail));
		// The challenge is already consumed if loading the actor fails after verification.
		await page.route('**/api/auth/me', (route) => route.abort(), { times: 1 });
		const signIn = page.getByRole('button', { name: 'Sign in' });
		await signIn.click();
		await expect(page.getByRole('alert')).toBeVisible();
		await signIn.click();
		await expect(page).toHaveURL(/\/people$/);
	});
});

for (const { theme, width } of AUDIT_MATRIX) {
	test.describe(`auth screens at ${width}px in ${theme} mode`, () => {
		test.use({ colorScheme: theme, viewport: { width, height: 812 } });
		test('all four forms pass the style audit', async ({ page }) => {
			for (const path of ['/login', '/login/verify', '/password', '/password/verify']) {
				await page.goto(path);
				await expect(page.locator('form')).toBeVisible();
				await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
				expect(await auditPage(page), path).toEqual([]);
			}
		});
	});
}
