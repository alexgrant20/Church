import { expect, test, type Page } from '@playwright/test';
import { branchEmail, email } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { familyEmail, seedPhase3 } from '../support/phase-3';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let member: Awaited<ReturnType<typeof signIn>>;
let admin: Awaited<ReturnType<typeof signIn>>;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	admin = await signIn(request, mail);
	await seedPhase3(request, mail);
	member = await signIn(request, mail, familyEmail);
});
test.afterAll(async () => mail?.close());

async function choose(page: Page, name: string) {
	await page.getByRole('button', { name: /Language|Bahasa/ }).click();
	const item = page.getByRole('menuitem', { name });
	expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(48);
	await item.click();
}
const language = (page: Page) => page.locator('html');

for (const [phone, expected] of [
	['id-ID', 'id'],
	['fr-FR', 'id'],
	['en-US', 'en']
] as const) {
	test('a first visit with a phone in ' + phone + ' opens in ' + expected, async ({ browser }) => {
		const context = await browser.newContext({ locale: phone });
		const page = await context.newPage();
		await page.goto('/login');
		await expect(language(page)).toHaveAttribute('lang', expected);
		await expect(
			page.getByRole('button', { name: expected === 'id' ? 'Lanjutkan' : 'Continue', exact: true })
		).toBeVisible();
		await context.close();
	});
}

test('changing the language keeps what was typed and is remembered', async ({ page }) => {
	await page.goto('/login');
	await page.getByLabel('Email').fill('andreas@example.test');
	await choose(page, 'Indonesia');
	await expect(page.getByRole('button', { name: 'Lanjutkan', exact: true })).toBeVisible();
	await expect(page.getByLabel('Email')).toHaveValue('andreas@example.test');
	await page.reload();
	await expect(language(page)).toHaveAttribute('lang', 'id');
});

test('the account language wins on a shared device and leaves at sign-out', async ({
	page,
	context
}) => {
	await context.addCookies(member);
	await page.goto('/me');
	await expect(language(page)).toHaveAttribute('lang', 'en');
	const saved = page.waitForResponse((response) => response.url().endsWith('/api/me/locale'));
	await choose(page, 'Indonesia');
	expect((await saved).ok()).toBe(true);
	await page.evaluate(() => localStorage.clear());
	await page.goto('/me');
	await expect(language(page)).toHaveAttribute('lang', 'id');
	await page.getByRole('button', { name: 'Keluar', exact: true }).click();
	await expect(page).toHaveURL('/login');
	await expect(language(page)).toHaveAttribute('lang', 'en');
});

test('a visitor whose session ended can still choose a language', async ({ page, context }) => {
	await context.addCookies(admin);
	await page.goto('/people');
	await expect(language(page)).toHaveAttribute('lang', 'en');
	await context.clearCookies();
	await page.goto('/login');
	await choose(page, 'Indonesia');
	await expect(language(page)).toHaveAttribute('lang', 'id');
	await page.reload();
	await expect(language(page)).toHaveAttribute('lang', 'id');
	await expect(page).toHaveURL('/login');
});

test('a code email follows the language on screen', async ({ page }) => {
	for (const [name, button, subject] of [
		['Indonesia', 'Kirim kode', /^Kode kata sandi GRII/],
		['English', 'Send code', /^GRII password code/]
	] as const) {
		// One account may ask for one password code every two minutes.
		const to = name === 'English' ? email : branchEmail;
		await page.goto('/password');
		await choose(page, name);
		await page.getByLabel('Email').fill(to);
		await page.getByRole('button', { name: button, exact: true }).click();
		await expect(page).toHaveURL('/password/verify');
		await mail.waitForMail({ to, match: subject });
	}
});
