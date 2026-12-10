import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { readCode, signIn, startAuthApi } from '../support/auth-mail';
import { fillJakarta, nik } from '../support/identity';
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
	const code = await readCode(mail, email);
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
	await readCode(mail, email);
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

async function reachPeople(page: Page) {
	const email = await sendCode(page, await linkToken(staff, jktId));
	await page.getByLabel('Email code').fill(await readCode(mail, email));
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Step 3 of 4')).toBeVisible();
	return email;
}

const person = (page: Page, n: number) => page.getByRole('group', { name: `Person ${n}` });

async function fillPerson(
	page: Page,
	block: Locator,
	fullName: string,
	date: string[],
	number?: string
) {
	await block.getByLabel('Full name', { exact: true }).fill(fullName);
	await block.getByRole('radio', { name: 'Female', exact: true }).check();
	const segments = block.getByRole('spinbutton');
	for (const [i, digits] of date.entries()) {
		await segments.nth(i).focus();
		await segments.nth(i).pressSequentially(digits);
	}
	if (number) await fillJakarta(page, block, number);
}

async function relation(page: Page, block: Locator, name: string) {
	await block.getByRole('combobox', { name: 'Household relation' }).click();
	await page.getByRole('option', { name, exact: true }).click();
}

test('a family of three registers and appears in the staff queue', async ({ page }) => {
	const email = await reachPeople(page);
	const first = person(page, 1);
	await expect(first.getByLabel('Email (optional)')).toHaveValue(email);
	await expect(first.getByLabel('Email (optional)')).toHaveAttribute('readonly', '');
	await fillPerson(page, first, 'Phone Registrant', ['12', '03', '1985'], nik());
	await relation(page, first, 'Head');
	await page.getByRole('button', { name: 'Add another person' }).click();
	const second = person(page, 2);
	// The registrant's address is copied to each added person.
	await expect(second.getByLabel('Address', { exact: true })).toHaveValue('1 Test Street');
	await expect(second.getByRole('combobox', { name: 'City' })).toHaveValue(
		'Kota Administrasi Jakarta Pusat'
	);
	await fillPerson(page, second, 'Phone Spouse', ['01', '02', '1986']);
	await second.getByLabel('Identity number', { exact: true }).fill(nik());
	await relation(page, second, 'Spouse');
	await page.getByRole('button', { name: 'Add another person' }).click();
	const baby = new Date(Date.now() - 90 * 86_400_000);
	const third = person(page, 3);
	await fillPerson(page, third, 'Phone Baby', [
		String(baby.getDate()).padStart(2, '0'),
		String(baby.getMonth() + 1).padStart(2, '0'),
		String(baby.getFullYear())
	]);
	await third.getByLabel('Identity number', { exact: true }).fill('');
	await relation(page, third, 'Child');
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Step 4 of 4')).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'Phone Spouse' })).toContainText(
		'••••'
	);
	await page.getByRole('button', { name: 'Send registration' }).click();
	await expect(
		page.getByText('Thank you. Your branch will review your registration and reply by email.')
	).toBeVisible();
	const queue = await (await staff.get(`/api/registrations?branchId=${jktId}`)).json();
	expect(queue.items.map((item: { registrantName: string }) => item.registrantName)).toContain(
		'Phone Registrant'
	);
});

test('a second head is explained under its relation', async ({ page }) => {
	await reachPeople(page);
	const first = person(page, 1);
	await fillPerson(page, first, 'Two Heads One', ['12', '03', '1985'], nik());
	await relation(page, first, 'Head');
	await page.getByRole('button', { name: 'Add another person' }).click();
	const second = person(page, 2);
	await fillPerson(page, second, 'Two Heads Two', ['12', '03', '1984']);
	await second.getByLabel('Identity number', { exact: true }).fill(nik());
	await relation(page, second, 'Head');
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(
		second.getByRole('combobox', { name: 'Household relation' })
	).toHaveAccessibleDescription('A household has exactly one head.');
	await expect(page.getByText('Step 3 of 4')).toBeVisible();
});

test('a registration stops offering more people at 20', async ({ page }) => {
	await reachPeople(page);
	const add = page.getByRole('button', { name: 'Add another person' });
	for (let i = 1; i < 20; i++) await add.click();
	await expect(person(page, 20)).toBeVisible();
	await expect(add).toHaveCount(0);
	await expect(page.getByText('A registration can hold at most 20 people.')).toBeVisible();
});
