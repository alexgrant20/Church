import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { branchEmail } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { fillJakarta, nik, pick } from '../support/identity';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

type Cookies = Awaited<ReturnType<APIRequestContext['storageState']>>['cookies'];
let mail: Awaited<ReturnType<typeof startAuthApi>>;
let admin: APIRequestContext;
let branchCookies: Cookies;
let superCookies: Cookies;
let originPerson: string;
let addUrl: string;

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	admin = await playwright.request.newContext({ baseURL });
	branchCookies = await signIn(admin, mail, branchEmail);
	originPerson = (await (await admin.get('/api/auth/me')).json()).personId;
	const person = await (await admin.get('/api/people/' + originPerson)).json();
	addUrl = '/households/' + person.householdId + '/add?from=' + originPerson;
	superCookies = await signIn(admin, mail);
});
test.afterAll(async () => {
	await admin?.dispose();
	await mail?.close();
});
test.beforeEach(async ({ context }) => {
	await context.addCookies(branchCookies);
});

async function fillPerson(block: Locator, fullName: string, year = '1988', number = nik()) {
	await block.getByLabel('Full name', { exact: true }).fill(fullName);
	await block.getByRole('radio', { name: 'Female', exact: true }).check();
	const segments = block.getByRole('spinbutton');
	for (const [i, digits] of ['23', '04', year].entries()) {
		await segments.nth(i).focus();
		await segments.nth(i).pressSequentially(digits);
	}
	await fillJakarta(block.page(), block, number);
}

async function relation(page: Page, block: Locator, name: string) {
	await block.getByRole('combobox', { name: 'Household relation' }).click();
	await page.getByRole('option', { name, exact: true }).click();
}

test('empty name is explained under the focused field and a future date blocks submission', async ({
	page
}) => {
	let posts = 0;
	page.on('request', (request) => {
		if (request.url().endsWith('/api/households') && request.method() === 'POST') posts++;
	});
	await page.goto('/people/new');
	const main = page.getByRole('main');
	const save = main.getByRole('button', { name: 'Save household' });
	await expect(save).toBeVisible();
	await expect(main.getByRole('combobox', { name: 'Branch' })).toHaveCount(0);
	await save.click();
	const name = main.getByLabel('Full name', { exact: true });
	await expect(name).toBeFocused();
	await expect(name).toHaveAccessibleDescription(/full name|required/i);
	const phone = main.getByRole('textbox', { name: 'Phone (optional)' });
	await phone.fill('abc');
	await phone.press('Tab');
	await expect(phone).toHaveAccessibleDescription(/valid phone number/);
	await phone.fill('');
	await fillPerson(main, 'Future date', '2099');
	await relation(page, main, 'Head');
	await save.click();
	await expect(main.getByRole('spinbutton').first()).toBeFocused();
	expect(posts).toBe(0);
});

test('two people save together after correcting a second head and an indexed API error', async ({
	page
}) => {
	await page.goto('/people/new');
	const add = page.getByRole('button', { name: 'Add another person' });
	const save = page.getByRole('button', { name: 'Save household' });
	await add.click();
	const first = page.getByRole('group', { name: 'Person 1', exact: true });
	const second = page.getByRole('group', { name: 'Person 2', exact: true });
	await fillPerson(first, 'First person');
	await first.getByLabel('Phone (optional)').fill('081234567890');
	await first.getByLabel('Email (optional)').fill('FIRST@EXAMPLE.TEST');
	await relation(page, first, 'Head');
	await fillPerson(second, 'Second person');
	await relation(page, second, 'Head');
	await save.click();
	const secondRelation = second.getByRole('combobox', { name: 'Household relation' });
	await expect(secondRelation).toHaveAccessibleDescription(/already has a head/i);
	await relation(page, second, 'Spouse');
	await add.click();
	await page
		.getByRole('group', { name: 'Person 3' })
		.getByRole('button', { name: 'Remove' })
		.click();
	await expect(add).toBeFocused();
	await page.route(
		'**/api/households',
		(route) =>
			route.fulfill({
				status: 422,
				json: { code: 'error_invalid', fields: { 'people.1.cityCode': 'error_required' } }
			}),
		{ times: 1 }
	);
	await save.click();
	const secondCity = second.getByRole('combobox', { name: 'City', exact: true });
	await expect(secondCity).toBeFocused();
	await expect(secondCity).toHaveAccessibleDescription('This field is required.');
	await expect(first.getByRole('combobox', { name: 'City', exact: true })).not.toHaveAttribute(
		'aria-invalid',
		'true'
	);
	await pick(page, second, 'City', 'jakarta barat', 'Kota Administrasi Jakarta Barat');
	const created = page.waitForResponse((r) => r.url().endsWith('/api/households') && r.ok());
	await save.click();
	const { people } = await (await created).json();
	await expect(page).toHaveURL(new RegExp('/people/' + people[0].id + '$'));
	const detail = await page.request.get('/api/people/' + people[0].id);
	expect(detail.ok()).toBe(true);
	const saved = await detail.json();
	expect(saved).toMatchObject({
		fullName: 'First person',
		birthDate: '1988-04-23',
		phone: '+6281234567890',
		email: 'first@example.test'
	});
	expect(saved.householdMembers.map((p: { fullName: string }) => p.fullName)).toEqual([
		'First person',
		'Second person'
	]);
});

test('add person keeps the return link, maps a head conflict and saves the corrected person', async ({
	page
}) => {
	await page.goto(addUrl);
	const main = page.getByRole('main');
	await expect(main.getByRole('link', { name: 'Back to person' })).toHaveAttribute(
		'href',
		'/people/' + originPerson
	);
	await fillPerson(main, 'Added person');
	await relation(page, main, 'Head');
	const add = main.getByRole('button', { name: 'Add to household' });
	await add.click();
	await expect(
		main.getByRole('combobox', { name: 'Household relation' })
	).toHaveAccessibleDescription(/already has a head/i);
	await relation(page, main, 'Child');
	const created = page.waitForResponse(
		(r) => r.url().endsWith('/people') && r.request().method() === 'POST' && r.ok()
	);
	await add.click();
	const person = await (await created).json();
	await expect(page).toHaveURL(new RegExp('/people/' + person.id + '$'));
	const detail = await (await page.request.get('/api/people/' + originPerson)).json();
	expect(detail.householdMembers).toContainEqual(
		expect.objectContaining({ id: person.id, fullName: 'Added person' })
	);
});

test('the branch field defaults to the current branch and allows a different destination', async ({
	page
}) => {
	await page.context().addCookies(superCookies);
	await page.goto('/people');
	await page.getByRole('combobox', { name: 'Branch' }).click();
	await page.getByRole('option', { name: 'Second branch' }).click();
	await page.getByRole('link', { name: 'Add household' }).first().click();
	const branch = page.getByRole('main').getByRole('combobox', { name: 'Branch' });
	await expect(branch).toHaveText('Second branch');
	await branch.click();
	await expect(page.getByRole('option', { name: 'All branches' })).toHaveCount(0);
	await page.getByRole('option', { name: 'Test branch' }).click();
	await expect(branch).toHaveText('Test branch');
	await expect(page.getByRole('complementary').getByRole('combobox')).toHaveText('Second branch');
});

for (const { width, theme } of AUDIT_MATRIX) {
	test(`household and add-person forms at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		for (const url of ['/people/new', addUrl]) {
			await page.goto(url);
			await expect(page.getByRole('textbox', { name: 'Full name' })).toBeVisible();
			await page.screenshot({
				path: test.info().outputPath(url === addUrl ? 'add-person.png' : 'household.png')
			});
			await page.getByRole('spinbutton').first().focus();
			expect(await auditPage(page)).toEqual([]);
			await page.getByRole('combobox', { name: 'Household relation' }).click();
			await expect(page.getByRole('listbox')).toBeVisible();
			expect(await auditPage(page)).toEqual([]);
		}
	});
}

test('a household with a NIK shows the Member ID and a masked number', async ({ page }) => {
	await page.goto('/people/new');
	const main = page.getByRole('main');
	const number = nik();
	await fillPerson(main, 'Nik Holder', '1988', number);
	await relation(page, main, 'Head');
	await main.getByRole('button', { name: 'Save household' }).click();
	await expect(page.getByRole('heading', { name: 'Nik Holder' })).toBeVisible();
	await expect(page.getByRole('main').getByText(/^GRII-\d{6}$/)).toBeVisible();
	const masked = number.slice(0, 4) + '•'.repeat(8) + number.slice(-4);
	await expect(page.getByText(masked)).toBeVisible();
	await expect(page.getByText('1 Test Street, Kota Administrasi Jakarta Pusat')).toBeVisible();
});

test('an address moved to Singapore saves as a foreign address', async ({ page }) => {
	await page.goto('/people/new');
	const main = page.getByRole('main');
	await fillPerson(main, 'Moving Abroad');
	await relation(page, main, 'Head');
	await pick(page, main, 'Country', 'singap', 'Singapore');
	await expect(main.getByRole('combobox', { name: 'Province', exact: true })).toHaveCount(0);
	await main.getByLabel('City', { exact: true }).fill('Singapore');
	await main.getByRole('button', { name: 'Save household' }).click();
	await expect(page.getByText('1 Test Street, Singapore, Singapore')).toBeVisible();
});

test('a NIK already in the register is explained under the field', async ({ page }) => {
	const taken = nik();
	await page.goto('/people/new');
	const main = page.getByRole('main');
	await fillPerson(main, 'First Owner', '1988', taken);
	await relation(page, main, 'Head');
	await main.getByRole('button', { name: 'Save household' }).click();
	await expect(page).toHaveURL(/\/people\/[\w-]+$/);
	await page.goto('/people/new');
	await fillPerson(main, 'Second Owner', '1988', taken);
	await relation(page, main, 'Head');
	await main.getByRole('button', { name: 'Save household' }).click();
	await expect(main.getByLabel('Identity number', { exact: true })).toHaveAccessibleDescription(
		'This identity number cannot be used. Contact the church office.'
	);
});
