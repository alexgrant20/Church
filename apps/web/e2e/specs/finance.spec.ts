import { expect, test, type Page } from '../support/test';
import { branchEmail } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { AUDIT_MATRIX, auditPage, overflowing } from '../support/style-audit';
import { churchDate } from '../support/worship';

// Later cases use what the first one recorded, so a retry has to run them all again.
test.describe.configure({ mode: 'serial' });

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let branchId: string;
let adminCookies: typeof cookies;
let otherBranchId: string;

test.beforeAll(async ({ request, playwright }) => {
	mail = await startAuthApi();
	cookies = await signIn(request, mail);
	const { items } = await (await request.get('/api/branches')).json();
	const idOf = (code: string) => items.find((branch: { code: string }) => branch.code === code).id;
	[branchId, otherBranchId] = [idOf('JKT'), idOf('SBY')];
	for (const [kind, name] of [
		['offering', 'Persembahan Utama'],
		['offering', 'Persembahan Gedung'],
		['income', 'Donasi']
	])
		expect((await request.post('/api/finance-categories', { data: { kind, name } })).ok()).toBe(
			true
		);
	const admin = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:4173' });
	adminCookies = await signIn(admin, mail, branchEmail);
	await admin.dispose();
});
test.afterAll(async () => mail?.close());

async function useBranch(page: Page, id: string, name: string) {
	await page.addInitScript(
		([id, name]) => {
			localStorage.setItem('grii-branch', id);
			localStorage.setItem('grii-branch-name', name);
		},
		[id, name]
	);
}

async function choose(page: Page, label: string, option: string) {
	await page.getByRole('dialog').getByLabel(label, { exact: true }).click();
	await page.getByRole('option', { name: option, exact: true }).click();
}

const money = (amount: string) => new RegExp('Rp\\s' + amount.replaceAll('.', '\\.') + '$');

test('a month from the first balance to the closed report', async ({ page, context }) => {
	await context.addCookies(cookies);
	await useBranch(page, branchId, 'Test branch');
	await page.goto('/finance');
	await page.getByRole('link', { name: 'Finance categories' }).click();
	await page.getByRole('button', { name: 'New category' }).click();
	const sheet = page.getByRole('dialog');
	await choose(page, 'Type', 'Expenses');
	await sheet.getByLabel('Category name').fill('Listrik dan air');
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('button', { name: 'Listrik dan air' })).toBeVisible();

	await page.goto('/finance');
	const last = new Date(churchDate().slice(0, 7) + '-01');
	last.setUTCMonth(last.getUTCMonth() - 1);
	const lastMonth = last.toLocaleDateString('en-GB', {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	});
	await page.getByLabel('First month').click();
	await page.getByRole('option', { name: lastMonth }).click();
	await page.getByLabel('Cash at the start (IDR)').fill('1.000.000');
	await page.getByLabel('Bank at the start (IDR)').fill('5000000');
	await page.getByRole('button', { name: 'Start cashbook' }).click();

	await page.getByRole('button', { name: 'Record offerings' }).click();
	const main = sheet.getByRole('group', { name: 'Persembahan Utama' });
	await main.getByLabel('Cash (IDR)').fill('300.000');
	await main.getByLabel('QRIS (IDR)').fill('12,5');
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(main.getByLabel('QRIS (IDR)')).toBeFocused();
	await main.getByLabel('QRIS (IDR)').fill('200.000');
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(sheet).toHaveCount(0);

	await page.getByRole('button', { name: 'Add transaction' }).click();
	await choose(page, 'Category', 'Listrik dan air');
	await sheet.getByLabel('Amount (IDR)').fill('1.450.000');
	const chooser = page.waitForEvent('filechooser');
	await sheet.getByRole('button', { name: 'Choose photo' }).click();
	await (await chooser).setFiles('../api/src/modules/attachment/fixtures/gps-orientation.jpg');
	await expect(sheet.getByRole('button', { name: 'Remove photo' })).toBeVisible();
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(sheet).toHaveCount(0);

	const cash = page.getByRole('row', { name: /^Cash/ }).getByRole('cell');
	await expect(cash.nth(4)).toHaveText(/-Rp\s150\.000$/);
	const total = page.getByRole('row', { name: /^Total/ }).getByRole('cell');
	await expect(total.nth(4)).toHaveText(money('5.050.000'));
	await expect(page.getByRole('row', { name: /^Midtrans/ })).toHaveCount(0);

	await page.getByRole('tab', { name: 'Transactions' }).click();
	await page.getByRole('button', { name: /Listrik dan air/ }).click();
	const thumb = sheet.getByRole('img', { name: 'Open the receipt photo' });
	await expect(thumb).toBeVisible();
	await expect
		.poll(() => thumb.evaluate((image: HTMLImageElement) => image.naturalWidth))
		.toBeGreaterThan(0);
	await page.keyboard.press('Escape');
	await page
		.getByRole('group', { name: 'Show' })
		.getByRole('button', { name: 'Offerings' })
		.click();
	await expect(page.getByRole('button', { name: /Listrik dan air/ })).toHaveCount(0);
	// An offering opens its whole day, with what was recorded.
	await page.getByRole('button', { name: /Persembahan Utama.*300/ }).click();
	await expect(main.getByLabel('Cash (IDR)')).toHaveValue('300.000');
	await page.keyboard.press('Escape');

	await page.getByRole('button', { name: 'Previous month' }).click();
	await page.getByRole('tab', { name: 'Summary' }).click();
	await expect(total.nth(4)).toHaveText(money('6.000.000'));
	await page.getByRole('button', { name: 'Close month' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Close month' }).click();
	await expect(page.getByText('Closed', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Reopen month' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Change opening balance' })).toHaveCount(0);

	await page.emulateMedia({ media: 'print' });
	await expect(page.getByText('Finance report ' + lastMonth, { exact: true })).toBeVisible();
	await expect(page.getByText('Closed', { exact: true })).toBeHidden();
});

test('a branch admin sees neither the menu item nor the pages', async ({ page, context }) => {
	await context.addCookies(adminCookies);
	await useBranch(page, otherBranchId, 'Second branch');
	for (const path of ['/finance', '/finance/categories']) {
		await page.goto(path);
		await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Finance' })).toHaveCount(0);
	}
});

for (const { width, theme } of AUDIT_MATRIX) {
	test('finance at ' + width + 'px in ' + theme, async ({ page, context }) => {
		await context.addCookies(cookies);
		await useBranch(page, branchId, 'Test branch');
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		const sheet = page.getByRole('dialog');
		await page.goto('/finance');
		await expect(page.getByRole('row', { name: /^Total/ })).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await page.getByRole('tab', { name: 'Transactions' }).click();
		await expect(page.getByRole('button', { name: /Persembahan Utama/ }).first()).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await page.getByRole('button', { name: /Listrik dan air/ }).click();
		await expect(sheet.getByRole('img')).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Record offerings' }).click();
		await expect(sheet.getByLabel('QRIS (IDR)').first()).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await page.goto('/finance/categories');
		await expect(page.getByRole('button', { name: 'Donasi' })).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
	});
}

test('finance reflows at 200% text size with large amounts', async ({ page, context }) => {
	await context.addCookies(cookies);
	await useBranch(page, otherBranchId, 'Second branch');
	const started = await page.request.put(`/api/branches/${otherBranchId}/finance`, {
		data: {
			firstMonth: churchDate().slice(0, 7),
			openingCash: 1_234_567_890,
			openingBank: 98_765_432_100
		}
	});
	expect(started.ok()).toBe(true);
	for (const width of [375, 700, 1280]) {
		await page.setViewportSize({ width, height: 812 });
		await page.goto('/finance');
		await expect(page.getByRole('row', { name: /^Total/ })).toBeVisible();
		await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
		expect(await page.evaluate(overflowing), width + 'px').toEqual([]);
		await page.getByRole('button', { name: 'Add transaction' }).click();
		await expect(page.getByRole('dialog').getByLabel('Amount (IDR)')).toBeVisible();
		expect(await page.evaluate(overflowing), width + 'px sheet').toEqual([]);
	}
});
