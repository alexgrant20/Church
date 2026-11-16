import { test, expect } from '@playwright/test';
import { signIn } from '../../login/sign-in';
import { ensureStaff } from '../../../../e2e-db';

const SUPER = 'e2e-settings-super@grii.test';
const ADMIN = 'e2e-settings-admin@grii.test';

test.beforeAll(async () => {
	await ensureStaff(SUPER, 'superadmin');
	await ensureStaff(ADMIN, 'branch_admin');
});

test('a superadmin switches the family tree off and on', async ({ page }) => {
	await signIn(page, SUPER);
	await page.goto('/settings');
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	const toggle = page.getByRole('switch', { name: 'Show the family tree' });
	await expect(toggle).toBeChecked();

	await toggle.uncheck();
	await expect(page.getByText('Saved')).toBeVisible();
	await page.reload();
	await expect(toggle).not.toBeChecked();

	await toggle.check();
	await expect(page.getByText('Saved').first()).toBeVisible();
	await page.reload();
	await expect(toggle).toBeChecked();
});

test('a branch admin sees no Settings link and cannot open settings', async ({ page }) => {
	await signIn(page, ADMIN);
	await page.goto('/dashboard');
	await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);
	const response = await page.goto('/settings');
	expect(response?.status()).toBe(403);
});
