import { test, expect, type Page } from '@playwright/test';
import { signIn } from '../../login/sign-in';
import { ensureStaff, sql } from '../../../../e2e-db';

// The tree switch is church-wide, so every test that reads or flips it lives in this one file,
// which Playwright runs serially.
const ADMIN = 'e2e-family-tree@grii.test';
const SUPER = 'e2e-family-tree-super@grii.test';
const KEY = 'membership.family_tree_enabled';

test.beforeAll(async () => {
	await ensureStaff(ADMIN, 'branch_admin');
	await ensureStaff(SUPER, 'superadmin');
	await sql`update system_settings set value = 'true'::jsonb where key = ${KEY}`;
});

async function personId(fullNameLike: string): Promise<string> {
	const [row] = await sql`select id from people where full_name ilike ${fullNameLike + '%'}
		and deleted_at is null order by created_at limit 1`;
	return row.id;
}

const current = (page: Page) => page.locator('[aria-current="true"]');

test('a branch admin opens Budi’s family tree', async ({ page }) => {
	await signIn(page, ADMIN);
	await page.goto(`/members/${await personId('Budi')}`);
	await page.getByRole('link', { name: 'Family tree' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Family tree' })).toBeVisible();
	await expect(current(page)).toContainText('Budi');

	// Andi, not Sari: member-record.e2e counts Sari's cross-branch audit rows in parallel.
	await page.getByRole('link', { name: /^Andi/ }).click();
	await expect(current(page)).toContainText('Andi');
	await page.getByRole('main').getByRole('link', { name: /^Andi/ }).first().click();
	await expect(page.getByRole('heading', { level: 1, name: /Andi/ })).toBeVisible();
});

test('the tree fits a phone', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await signIn(page, ADMIN);
	await page.goto(`/members/${await personId('Budi')}/tree`);
	await expect(current(page)).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('a superadmin switches the family tree off and on', async ({ page }) => {
	const budi = await personId('Budi');
	await signIn(page, SUPER);
	await page.goto('/settings');
	await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
	const toggle = page.getByRole('switch', { name: 'Show the family tree' });
	await expect(toggle).toBeChecked();

	await toggle.uncheck();
	await expect(page.getByText('Saved')).toBeVisible();
	await page.reload();
	await expect(toggle).not.toBeChecked();
	await page.goto(`/members/${budi}`);
	await expect(page.getByRole('link', { name: 'Family tree' })).toHaveCount(0);
	expect((await page.goto(`/members/${budi}/tree`))?.status()).toBe(404);

	await page.goto('/settings');
	await toggle.check();
	await expect(page.getByText('Saved')).toBeVisible();
	await page.reload();
	await expect(toggle).toBeChecked();
});

test('a branch admin sees no Settings link and cannot open settings', async ({ page }) => {
	await signIn(page, ADMIN);
	await page.goto('/dashboard');
	await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);
	expect((await page.goto('/settings'))?.status()).toBe(403);
});
