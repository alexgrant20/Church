import { expect, test, type APIRequestContext, type Page } from '../support/test';
import { email } from '../support/auth-account';
import { readCode, signIn, startAuthApi } from '../support/auth-mail';
import { seedMemberFamily, signInWithForm } from '../support/member';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let staff: APIRequestContext;
let family: Awaited<ReturnType<typeof seedMemberFamily>>;
type Cookies = Awaited<ReturnType<typeof signIn>>;
// Each address gets at most three codes per 15 minutes, so most tests reuse one sign-in.
const cookies: Record<'parent' | 'teen', Cookies> = { parent: [], teen: [] };

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	staff = await playwright.request.newContext({ baseURL });
	await signIn(staff, mail);
	const branches = await (await staff.get('/api/branches')).json();
	const branchId = branches.items.find((b: { name: string }) => b.name === 'Test branch').id;
	family = await seedMemberFamily(staff, mail, branchId);
	for (const who of ['parent', 'teen'] as const) {
		const member = await playwright.request.newContext({ baseURL });
		cookies[who] = await signIn(member, mail, family.emails[who]);
		await member.dispose();
	}
});

async function openAs(page: Page, who: 'parent' | 'teen') {
	await page.context().addCookies(cookies[who]);
	await page.goto('/me');
}
test.afterAll(async () => {
	await staff?.dispose();
	await mail?.close();
});

test('a member without roles lands on Home and can open their household', async ({ page }) => {
	const checkIn = page.waitForResponse('**/api/me/check-in');
	await signInWithForm(page, mail, family.emails.parent);
	await expect(page).toHaveURL(/\/$/);
	// This church has no service, so the reply is empty; Home has to cope with that.
	expect(await (await checkIn).text()).toBe('');
	await expect(page.getByText('No services published yet for this week.')).toBeVisible();
	await page.goto('/me');
	await expect(page.getByRole('heading', { name: 'Me', level: 1 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'My household', level: 2 })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});

test('staff land on people and can open their own household', async ({ page }) => {
	await signInWithForm(page, mail, email);
	await expect(page).toHaveURL(/\/people$/);
	await page.goto('/me');
	await expect(page.getByRole('heading', { name: 'Me', level: 1 })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'My household', level: 2 })).toBeVisible();
});

test('a signed-out visitor is sent to sign in', async ({ page }) => {
	await page.goto('/me');
	await expect(page).toHaveURL(/\/login$/);
});

const card = (page: Page, name: string) => page.getByRole('listitem').filter({ hasText: name });

test('a parent may edit themselves and their child, not their spouse', async ({ page }) => {
	const [parent, spouse, child, , toddler] = family.names;
	await openAs(page, 'parent');
	await expect(card(page, parent).getByRole('link', { name: 'Edit' })).toBeVisible();
	await expect(card(page, child).getByRole('link', { name: 'Edit' })).toBeVisible();
	await expect(card(page, spouse).getByRole('link', { name: 'Edit' })).toHaveCount(0);
	await expect(card(page, toddler)).toContainText('No identity number');
	await expect(card(page, parent)).toContainText(/GRII-\d{6}/);
	await expect(page.getByRole('link', { name: 'Add a person' })).toBeVisible();
	await card(page, spouse).getByRole('link', { name: spouse }).click();
	await expect(page.getByRole('heading', { name: spouse, level: 1 })).toBeVisible();
	await expect(page.getByText(/^•{12}\d{4}$/)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0);
});

test('a 16-year-old may edit only themselves and cannot add people', async ({ page }) => {
	const [parent, , , teen] = family.names;
	await openAs(page, 'teen');
	await expect(card(page, teen).getByRole('link', { name: 'Edit' })).toBeVisible();
	await expect(card(page, parent).getByRole('link', { name: 'Edit' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(1);
	await expect(page.getByRole('link', { name: 'Add a person' })).toHaveCount(0);
});

test("a parent edits their child's phone and the history names the parent", async ({ page }) => {
	const [parent, , child] = family.names;
	await openAs(page, 'parent');
	await card(page, child).getByRole('link', { name: 'Edit' }).click();
	await expect(page.getByRole('heading', { name: child, level: 1 })).toBeVisible();
	await expect(page.getByLabel('Birth date')).toHaveCount(0);
	await expect(page.getByText('Ask your church office to change this.').first()).toBeVisible();
	await expect(page.getByLabel('Identity number')).toHaveCount(0);
	await page.getByLabel('Phone (optional)').fill('081234567890');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`/me/people/${family.ids.child.id}$`));
	await expect(page.getByText('+6281234567890')).toBeVisible();
	const history = await (await staff.get(`/api/people/${family.ids.child.id}/history`)).json();
	expect(history.items[0]).toMatchObject({ actorName: parent });
});

test('a taken email is refused before any code is sent', async ({ page }) => {
	const [parent] = family.names;
	await openAs(page, 'parent');
	await card(page, parent).getByRole('link', { name: 'Edit' }).click();
	await page.getByRole('link', { name: 'Change email' }).click();
	await page.getByLabel('Email').fill(email);
	await page.getByRole('button', { name: 'Send code' }).click();
	await expect(page.getByLabel('Email')).toHaveAccessibleDescription(
		'This email cannot be used. Use another email or contact the church office.'
	);
	await expect(page.getByLabel('Email code')).toHaveCount(0);
});

test('a member changes their email with a code', async ({ page }) => {
	const [, , , teen] = family.names;
	await openAs(page, 'teen');
	await card(page, teen).getByRole('link', { name: 'Edit' }).click();
	await page.getByRole('link', { name: 'Change email' }).click();
	const next = `teen-new${Date.now()}@example.test`;
	await page.getByLabel('Email').fill(next);
	await page.getByRole('button', { name: 'Send code' }).click();
	await page.getByLabel('Email code').fill(await readCode(mail, next));
	await page.getByRole('button', { name: 'Continue' }).click();
	await expect(page.getByText('Email saved. You can now sign in with it.')).toBeVisible();
	await expect(page.getByText(next)).toBeVisible();
});

test('a parent adds a baby and staff see it waiting', async ({ page }) => {
	await openAs(page, 'parent');
	await page.getByRole('link', { name: 'Add a person' }).click();
	const baby = new Date(Date.now() - 20 * 86_400_000);
	await page.getByLabel('Full name', { exact: true }).fill('Member Newborn');
	await page.getByRole('radio', { name: 'Male', exact: true }).check();
	const segments = page.getByRole('spinbutton');
	for (const [i, digits] of [
		String(baby.getDate()).padStart(2, '0'),
		String(baby.getMonth() + 1).padStart(2, '0'),
		String(baby.getFullYear())
	].entries()) {
		await segments.nth(i).focus();
		await segments.nth(i).pressSequentially(digits);
	}
	await expect(page.getByLabel('Address', { exact: true })).toHaveValue('3 Member Street');
	await page.getByRole('combobox', { name: 'Household relation' }).click();
	await page.getByRole('option', { name: 'Child', exact: true }).click();
	await page.getByRole('button', { name: 'Send for approval' }).click();
	await expect(page.getByText('Sent for approval. Your branch will review it.')).toBeVisible();
	const queue = await (await staff.get('/api/registrations')).json();
	expect(queue.items).toContainEqual(expect.objectContaining({ kind: 'addition', peopleCount: 1 }));
});
