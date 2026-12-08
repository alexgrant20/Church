import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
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

const card = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

test('a parent may edit themselves and their child, not their spouse', async ({ page }) => {
	const [parent, spouse, child, , toddler] = family.names;
	await signInWithForm(page, mail, family.emails.parent);
	await expect(card(page, parent).getByRole('link', { name: 'Edit' })).toBeVisible();
	await expect(card(page, child).getByRole('link', { name: 'Edit' })).toBeVisible();
	await expect(card(page, spouse).getByRole('link', { name: 'Edit' })).toHaveCount(0);
	await expect(card(page, toddler)).toContainText('No identity number');
	await expect(card(page, parent)).toContainText(/GRII-\d{6}/);
	await expect(page.getByRole('link', { name: 'Add a person' })).toBeVisible();
	await card(page, spouse).getByRole('link', { name: spouse }).click();
	await expect(page.getByRole('heading', { name: spouse, level: 1 })).toBeVisible();
	await expect(page.getByText(/^3174•+\d{4}$/)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0);
});

test('a 16-year-old may edit only themselves and cannot add people', async ({ page }) => {
	const [parent, , , teen] = family.names;
	await signInWithForm(page, mail, family.emails.teen);
	await expect(card(page, teen).getByRole('link', { name: 'Edit' })).toBeVisible();
	await expect(card(page, parent).getByRole('link', { name: 'Edit' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(1);
	await expect(page.getByRole('link', { name: 'Add a person' })).toHaveCount(0);
});
