import { expect, test, type Locator, type Page } from '@playwright/test';
import { branchEmail, email, password } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let branchCookies: Awaited<ReturnType<typeof signIn>>;
let otherBranchPerson: string;

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	const request = await playwright.request.newContext({ baseURL });
	await signIn(request, mail);
	otherBranchPerson = (await (await request.get('/api/auth/me')).json()).personId;
	branchCookies = await signIn(request, mail, branchEmail);
	await request.dispose();
});
test.afterAll(async () => mail?.close());

async function fillPerson(page: Page, block: Locator, name: string, relation: string) {
	await block.getByLabel('Full name', { exact: true }).fill(name);
	await block.getByRole('radio', { name: 'Female', exact: true }).check();
	const segments = block.getByRole('spinbutton');
	for (const [i, digits] of ['23', '04', '1988'].entries()) {
		await segments.nth(i).focus();
		await segments.nth(i).pressSequentially(digits);
	}
	await block.getByLabel('Address', { exact: true }).fill('Jl. Darmo No. 5');
	await block.getByLabel('City', { exact: true }).fill('Surabaya');
	await block.getByRole('combobox', { name: 'Household relation' }).click();
	await page.getByRole('option', { name: relation, exact: true }).click();
}

test('staff log in with a password and an email code and land on people', async ({ page }) => {
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page).toHaveURL(/\/login\/verify$/);
	await page.getByLabel('Email code').fill(await mail.code());
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/people$/);
	await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
});

test.describe('as a branch admin', () => {
	test.beforeEach(async ({ context }) => context.addCookies(branchCookies));

	test('creates a household of two, edits a person and sees the change in history', async ({
		page
	}) => {
		await page.goto('/people/new');
		await page.getByRole('button', { name: 'Add another person' }).click();
		await fillPerson(
			page,
			page.getByRole('group', { name: 'Person 1', exact: true }),
			'Dewi Kusuma',
			'Head'
		);
		await fillPerson(
			page,
			page.getByRole('group', { name: 'Person 2', exact: true }),
			'Sari Kusuma',
			'Child'
		);
		await page.getByRole('button', { name: 'Save household' }).click();
		await expect(page).toHaveURL(/\/people\/[0-9a-f-]{36}$/);
		await expect(page.getByRole('heading', { name: 'Dewi Kusuma', exact: true })).toBeVisible();
		await page.getByRole('tab', { name: 'Household' }).click();
		await page.getByRole('link', { name: 'Sari Kusuma' }).click();
		await expect(page.getByRole('heading', { name: 'Sari Kusuma', exact: true })).toBeVisible();

		await page.getByRole('link', { name: 'Edit', exact: true }).click();
		await page.getByLabel('City').fill('Sidoarjo');
		await page.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(page.getByRole('tabpanel').getByText('Sidoarjo')).toBeVisible();
		await page.getByRole('tab', { name: 'History' }).click();
		await expect(page.getByText('Branch staff changed City: Surabaya → Sidoarjo')).toBeVisible();
	});

	test("gets not-found for another branch's person", async ({ page }) => {
		await page.goto('/people/' + otherBranchPerson);
		await expect(page.getByRole('alert')).toHaveText('The person could not be found.');
		await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
	});
});
