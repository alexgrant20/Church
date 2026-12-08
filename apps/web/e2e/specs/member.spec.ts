import { expect, test, type APIRequestContext } from '@playwright/test';
import { email } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedMemberFamily, signInWithForm } from '../support/member';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let staff: APIRequestContext;
let family: Awaited<ReturnType<typeof seedMemberFamily>>;

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	staff = await playwright.request.newContext({ baseURL });
	await signIn(staff, mail);
	const branches = await (await staff.get('/api/branches')).json();
	const branchId = branches.items.find((b: { name: string }) => b.name === 'Test branch').id;
	family = await seedMemberFamily(staff, mail, branchId);
});
test.afterAll(async () => {
	await staff?.dispose();
	await mail?.close();
});

test('a member without roles lands on their household', async ({ page }) => {
	await signInWithForm(page, mail, family.emails.parent);
	await expect(page).toHaveURL(/\/me$/);
	await expect(page.getByRole('heading', { name: 'My household', level: 1 })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('staff land on people and can open their own household', async ({ page }) => {
	await signInWithForm(page, mail, email);
	await expect(page).toHaveURL(/\/people$/);
	await page.goto('/me');
	await expect(page.getByRole('heading', { name: 'My household', level: 1 })).toBeVisible();
});

test('a signed-out visitor is sent to sign in', async ({ page }) => {
	await page.goto('/me');
	await expect(page).toHaveURL(/\/login$/);
});
