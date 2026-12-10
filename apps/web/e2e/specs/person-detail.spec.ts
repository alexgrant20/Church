import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { branchEmail } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { jakarta, nik } from '../support/identity';
import { longName } from '../support/people-list-fixture';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let admin: APIRequestContext;
let branchId: string;
let staffId: string;
let outsideId: string;

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	admin = await playwright.request.newContext({ baseURL });
	await signIn(admin, mail);
	outsideId = (await (await admin.get('/api/auth/me')).json()).personId;
	cookies = await signIn(admin, mail, branchEmail);
	const actor = await (await admin.get('/api/auth/me')).json();
	staffId = actor.personId;
	branchId = actor.roles[0].branchId;
});
test.afterAll(async () => {
	await admin?.dispose();
	await mail?.close();
});
test.beforeEach(async ({ context }) => {
	await context.addCookies(cookies);
});

async function family(name: string) {
	const fields = {
		sex: 'female',
		nickname: '2000-01-02',
		birthDate: '1985-02-03',
		addressLine: '12 Test Street',
		...jakarta
	};
	const response = await admin.post('/api/households', {
		data: {
			branchId,
			people: [
				{
					...fields,
					fullName: name,
					householdRelation: 'head',
					identityType: 'nik',
					identityNumber: nik()
				},
				{
					...fields,
					fullName: name + ' Jr',
					householdRelation: 'child',
					identityType: 'nik',
					identityNumber: nik()
				}
			]
		}
	});
	expect(response.ok()).toBe(true);
	return (await response.json()) as { id: string; people: { id: string }[] };
}

async function menu(page: Page, name: string, action: string) {
	await page.getByRole('button', { name: 'Actions for ' + name, exact: true }).click();
	await page.getByRole('menuitem', { name: action, exact: true }).click();
}

test('editing the address records the actor, field and values in history', async ({ page }) => {
	const name = 'History person';
	const { people, id } = await family(name);
	const url = '/people/' + people[0].id;
	await page.goto(url);
	await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
	await page.getByRole('tab', { name: 'Household' }).click();
	await expect(page.getByRole('link', { name: name + ' Jr' })).toHaveAttribute(
		'href',
		'/people/' + people[1].id
	);
	await expect(page.getByRole('tabpanel').getByText('Child')).toBeVisible();
	await menu(page, name, 'Add to household');
	await expect(page).toHaveURL(
		new RegExp('/households/' + id + '/add\\?from=' + people[0].id + '$')
	);
	await page.getByRole('link', { name: 'Back to person' }).click();
	await page.getByRole('link', { name: 'Edit', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Change', exact: true })).toBeVisible();
	await expect(page.getByLabel('Identity number', { exact: true })).toBeHidden();
	await expect(page.getByLabel('Address', { exact: true })).toHaveValue('12 Test Street');
	await expect(page.getByLabel('Nickname (optional)')).toHaveValue('2000-01-02');
	await page.getByLabel('Address', { exact: true }).fill('9 Bandung Road');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page).toHaveURL(new RegExp(url + '$'));
	await expect(page.getByRole('tabpanel').getByText(/9 Bandung Road/)).toBeVisible();
	await page.getByRole('tab', { name: 'History' }).click();
	await expect(
		page.getByText('Branch staff changed Address: 12 Test Street → 9 Bandung Road')
	).toBeVisible();
	await expect(page.getByRole('tabpanel').locator('time').first()).toContainText(
		/Today \d{2}:\d{2}/
	);
});

test('a conflicting save preserves the draft until Reload is chosen', async ({ page, context }) => {
	const { people } = await family('Two tabs');
	const url = '/people/' + people[0].id + '/edit';
	const second = await context.newPage();
	await Promise.all([page.goto(url), second.goto(url)]);
	await page.getByLabel('Address', { exact: true }).fill('Depok Street');
	await second.getByLabel('Address', { exact: true }).fill('Semarang Street');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('tabpanel').getByText(/Depok Street/)).toBeVisible();
	await second.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(second.getByRole('alert')).toHaveText(
		'This person was changed by someone else. Reload to see the latest.'
	);
	await expect(second.getByLabel('Address', { exact: true })).toHaveValue('Semarang Street');
	await second.getByRole('button', { name: 'Reload' }).click();
	await expect(second.getByLabel('Address', { exact: true })).toHaveValue('Depok Street');
	await expect(second.getByRole('alert')).toHaveCount(0);
});

test('history retries in its tab and loads older changes by cursor', async ({ page }) => {
	const { people } = await family('Paged history');
	const url = '/people/' + people[0].id;
	let { updatedAt } = await (await admin.get('/api' + url)).json();
	for (let n = 0; n < 50; n++) {
		const response = await admin.patch('/api' + url, {
			data: { addressLine: 'Street ' + n, updatedAt }
		});
		expect(response.ok()).toBe(true);
		updatedAt = (await response.json()).updatedAt;
	}
	await page.route('**/history', (route) => route.fulfill({ status: 503, json: {} }), { times: 1 });
	await page.goto(url);
	await page.getByRole('tab', { name: 'History' }).click();
	const panel = page.getByRole('tabpanel');
	await expect(panel.getByRole('alert')).toHaveText('The person’s history could not be loaded.');
	await panel.getByRole('button', { name: 'Retry' }).click();
	await expect(panel.getByRole('listitem')).toHaveCount(50);
	const older = page.waitForRequest((request) => request.url().includes('/history?cursor='));
	await panel.getByRole('listitem').last().scrollIntoViewIfNeeded();
	await older;
	await expect(panel.getByRole('listitem').last()).toContainText('Branch staff added this person.');
	await expect(panel.getByRole('listitem')).toHaveCount(51);
});

test('removing a person returns to the list and leaves their relative', async ({ page }) => {
	const name = 'Removed person';
	const { people } = await family(name);
	await page.goto('/people/' + people[0].id);
	await menu(page, name, 'Remove person');
	const dialog = page.getByRole('alertdialog', { name: 'Remove ' + name + '?' });
	await dialog.getByRole('button', { name: 'Remove person' }).click();
	await expect(page).toHaveURL(/\/people$/);
	await expect(page.getByRole('link', { name: name + ' Jr' })).toBeVisible();
	await expect(page.getByRole('link', { name, exact: true })).toHaveCount(0);
});

test('removing a household names its size and removes both people', async ({ page }) => {
	const name = 'Removed household';
	const { people } = await family(name);
	await page.goto('/people/' + people[0].id);
	await menu(page, name, 'Remove household');
	const dialog = page.getByRole('alertdialog', {
		name: 'Remove the household of ' + name + ' and its 2 people?'
	});
	await dialog.getByRole('button', { name: 'Remove household' }).click();
	await expect(page).toHaveURL(/\/people$/);
	for (const { id } of people) expect((await admin.get('/api/people/' + id)).status()).toBe(404);
});

test('staff roles prevent removal and the explanation stays inside the dialog', async ({
	page
}) => {
	await page.goto('/people/' + staffId);
	await menu(page, 'Branch staff', 'Remove person');
	const dialog = page.getByRole('alertdialog');
	await dialog.getByRole('button', { name: 'Remove person' }).click();
	await expect(dialog.getByRole('alert')).toContainText(/staff role/i);
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(page.getByRole('button', { name: 'Actions for Branch staff' })).toBeFocused();
});

test('a branch admin gets the not-found block for another branch on detail and edit', async ({
	page
}) => {
	for (const suffix of ['', '/edit']) {
		await page.goto('/people/' + outsideId + suffix);
		await expect(page.getByRole('alert')).toHaveText('The person could not be found.');
		await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Back to people' })).toBeVisible();
		await expect(page.getByText('Test staff', { exact: true })).toHaveCount(0);
	}
});

for (const { width, theme } of AUDIT_MATRIX) {
	test(`person detail, removal dialog and edit at ${width}px in ${theme} mode`, async ({
		page
	}) => {
		const { people } = await family(longName);
		const url = '/people/' + people[0].id;
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		await page.goto(url);
		await expect(page.getByRole('heading', { name: longName })).toBeVisible();
		await page.screenshot({ path: test.info().outputPath('detail.png') });
		expect(await auditPage(page)).toEqual([]);
		await menu(page, longName, 'Remove household');
		await expect(page.getByRole('alertdialog')).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await page.goto(url + '/edit');
		await expect(page.getByLabel('Full name', { exact: true })).toHaveValue(longName);
		expect(await auditPage(page)).toEqual([]);
	});
}
