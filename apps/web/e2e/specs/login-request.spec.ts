import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { readCode, signIn, startAuthApi } from '../support/auth-mail';
import { seedMemberFamily } from '../support/member';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let staff: APIRequestContext;
let family: Awaited<ReturnType<typeof seedMemberFamily>>;
let spouse: { memberId: string; birthDate: string; fullName: string };
let visitors = 0;

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	staff = await playwright.request.newContext({ baseURL });
	await signIn(staff, mail);
	const branches = await (await staff.get('/api/branches')).json();
	const branchId = branches.items.find((b: { name: string }) => b.name === 'Test branch').id;
	family = await seedMemberFamily(staff, mail, branchId);
	spouse = await (await staff.get(`/api/people/${family.ids.spouse.id}`)).json();
});
test.afterAll(async () => {
	await staff?.dispose();
	await mail?.close();
});
test.beforeEach(async ({ page }) => {
	visitors += 1;
	await page.setExtraHTTPHeaders({ 'x-forwarded-for': `10.2.${visitors >> 8}.${visitors & 255}` });
});

async function request(page: Page, birthDate: string[]) {
	await page.goto('/login');
	await page.getByRole('link', { name: 'No email on record? Request a login' }).click();
	await expect(page.getByText('Step 1 of 3')).toBeVisible();
	const email = `seeker${Date.now()}${visitors}@example.test`;
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send code' }).click();
	await page.getByLabel('Email code').fill(await readCode(mail, email));
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Step 3 of 3')).toBeVisible();
	await page.getByLabel('Member ID').fill(spouse.memberId);
	const segments = page.getByRole('spinbutton');
	for (const [i, digits] of birthDate.entries()) {
		await segments.nth(i).focus();
		await segments.nth(i).pressSequentially(digits);
	}
	await page.getByRole('button', { name: 'Send request' }).click();
	await expect(
		page.getByText('Your request was sent. Your branch will reply by email.')
	).toBeVisible();
	await expect(
		page.getByText('If you already have an email with us but forgot it, contact the church office.')
	).toBeVisible();
	return email;
}

const pending = async () =>
	((await (await staff.get('/api/login-requests')).json()).items as { email: string }[]).map(
		(item) => item.email
	);

test('a member without an email requests a login and staff see it', async ({ page }) => {
	const [year, month, day] = spouse.birthDate.split('-');
	const email = await request(page, [day, month, year]);
	expect(await pending()).toContain(email);
});

test('a wrong birth date ends on the same screen and reaches no one', async ({ page }) => {
	const [year, month] = spouse.birthDate.split('-');
	const email = await request(page, ['28', month === '02' ? '03' : '02', year]);
	expect(await pending()).not.toContain(email);
});
