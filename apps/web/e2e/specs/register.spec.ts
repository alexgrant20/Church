import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { linkToken } from '../support/registration';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let staff: APIRequestContext;
let jktId: string;
let visitors = 0;

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	staff = await playwright.request.newContext({ baseURL });
	await signIn(staff, mail);
	const branches = await (await staff.get('/api/branches')).json();
	jktId = branches.items.find((b: { name: string }) => b.name === 'Test branch').id;
});
test.afterAll(async () => {
	await staff?.dispose();
	await mail?.close();
});
// Each visitor gets its own address, so per-IP limits count one family at a time.
test.beforeEach(async ({ page }) => {
	visitors += 1;
	await page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.1.${visitors >> 8}.${visitors & 255}` });
});

async function sendCode(page: Page, token: string) {
	const email = `register${Date.now()}@example.test`;
	await page.goto(`/register/${token}`);
	await expect(page.getByText('Step 1 of 4')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Register with Test branch' })).toBeVisible();
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send code' }).click();
	await expect(page.getByText('Step 2 of 4')).toBeVisible();
	return email;
}

test('a family verifies their email and reaches the people step', async ({ page }) => {
	const email = await sendCode(page, await linkToken(staff, jktId));
	await expect(
		page.getByText('No code? If you are already registered, log in or contact the church office.')
	).toBeVisible();
	const code = await mail.code(email);
	await page.getByLabel('Email code').fill(code === '000000' ? '111111' : '000000');
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByLabel('Email code')).toHaveAccessibleDescription(
		'Enter a valid six-digit code from your latest email.'
	);
	await page.getByLabel('Email code').fill(code);
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Step 3 of 4')).toBeVisible();
	await expect(page).toHaveURL(/\?step=3$/);
	await page.goBack();
	await page.goBack();
	await expect(page.getByText('Step 1 of 4')).toBeVisible();
	await expect(page.getByLabel('Email')).toHaveValue(email);
});

test('reloading after the code step starts again at the email step', async ({ page }) => {
	const email = await sendCode(page, await linkToken(staff, jktId));
	await mail.code(email);
	await page.reload();
	await expect(page.getByText('Step 1 of 4')).toBeVisible();
	await expect(page.getByLabel('Email')).toHaveValue('');
});

test('a rotated link shows the invalid-link page', async ({ page }) => {
	const old = await linkToken(staff, jktId);
	expect((await staff.post(`/api/branches/${jktId}/registration-link`)).ok()).toBe(true);
	await page.goto(`/register/${old}`);
	await expect(
		page.getByText('This link is not valid. Ask your church office for the current QR code.')
	).toBeVisible();
	await expect(page.getByLabel('Email')).toHaveCount(0);
});
