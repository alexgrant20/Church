import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { branchName, longName, seedPeople } from '../support/people-list-fixture';
import { auditPage, AUDIT_MATRIX } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let admin: APIRequestContext;
let state: Awaited<ReturnType<APIRequestContext['storageState']>>;
let seed: Awaited<ReturnType<typeof seedPeople>>;
const peopleUrl = /\/api\/people(?:\?|$)/;
const names = (page: Page) => page.getByRole('table', { name: 'People' }).getByRole('link');

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	admin = await playwright.request.newContext({ baseURL });
	const cookies = await signIn(admin, mail);
	seed = await seedPeople(admin);
	state = {
		cookies,
		origins: [
			{
				origin: baseURL!,
				localStorage: [
					{ name: 'grii-branch', value: seed.branchId },
					{ name: 'grii-branch-name', value: branchName }
				]
			}
		]
	};
});
test.afterAll(async () => {
	await admin?.dispose();
	await mail?.close();
});
test.beforeEach(async ({ context }) => {
	await context.setStorageState(state);
});

async function scrollToEnd(page: Page) {
	await page.getByRole('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
}

test('scrolling loads all 120 people once using the server cursors', async ({ page }) => {
	const requests: URL[] = [];
	page.on('request', (req) => {
		if (peopleUrl.test(req.url())) requests.push(new URL(req.url()));
	});
	await page.goto('/people');
	await expect(names(page)).toHaveCount(50);
	expect(requests).toHaveLength(1);
	await expect(page.getByRole('main').getByText(branchName)).toBeVisible();
	await expect(page.getByRole('link', { name: 'Add household' })).toHaveAttribute(
		'href',
		'/people/new'
	);
	for (const count of [100, 120]) {
		await scrollToEnd(page);
		await expect(names(page)).toHaveCount(count);
	}
	await scrollToEnd(page);
	const links = await names(page).evaluateAll((elements) =>
		elements.map((el) => el.getAttribute('href'))
	);
	expect(links.sort()).toEqual(seed.ids.map((id) => '/people/' + id).sort());
	expect(requests.map((url) => url.searchParams.get('branchId'))).toEqual(
		Array(3).fill(seed.branchId)
	);
	expect(requests.map((url) => url.searchParams.get('cursor'))).toEqual([
		null,
		expect.any(String),
		expect.any(String)
	]);
	const header = page.getByRole('columnheader', { name: 'Birth date' });
	await expect(header).toBeInViewport();
});

test('search waits 250 ms after the last edit and matches names and nicknames', async ({
	page
}) => {
	await page.clock.install();
	await page.goto('/people');
	await expect(names(page)).toHaveCount(50);
	await page.clock.pauseAt(new Date(Date.now() + 1000));
	const queries: string[] = [];
	page.on('request', (req) => {
		if (peopleUrl.test(req.url())) queries.push(new URL(req.url()).searchParams.get('q') ?? '');
	});
	const search = page.getByRole('searchbox', { name: 'Search people' });
	await search.fill('bu');
	await page.clock.runFor(200);
	await search.fill('budi');
	await page.clock.runFor(249);
	expect(queries).toEqual([]);
	await page.clock.runFor(1);
	await expect(names(page)).toHaveText([longName, 'Budi Santoso']);
	expect(queries).toEqual(['budi']);
});

test('retry continues from the failed cursor and keeps the loaded people', async ({ page }) => {
	await page.goto('/people');
	await expect(names(page)).toHaveCount(50);
	await page.route(
		peopleUrl,
		(route) =>
			route.fulfill({
				status: 500,
				json: { code: 'error_unexpected' }
			}),
		{ times: 1 }
	);
	await scrollToEnd(page);
	await expect(page.getByRole('alert')).toHaveText('People could not be loaded.');
	await expect(names(page)).toHaveCount(50);
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(names(page)).toHaveCount(100);
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('switching branches resets the results even if an older request finishes last', async ({
	page
}) => {
	const empty = await admin.post('/api/branches', {
		data: {
			code: 'EMPTY',
			name: 'Empty branch',
			city: 'Bogor',
			addressLine: '1 Street',
			timezone: 'Asia/Jakarta'
		}
	});
	expect(empty.ok()).toBe(true);
	const delayed = page.waitForRequest(peopleUrl);
	const gate = Promise.withResolvers<void>();
	await page.route(
		peopleUrl,
		async (route) => {
			const response = await route.fetch();
			await gate.promise;
			await route.fulfill({ response });
		},
		{ times: 1 }
	);
	await page.goto('/people');
	await delayed;
	try {
		await page.getByRole('combobox', { name: 'Branch' }).click();
		await page.getByRole('option', { name: 'Empty branch' }).click();
		await expect(page.getByRole('main').getByText('Empty branch')).toBeVisible();
		await expect(page.getByText('No people in this branch yet.')).toBeVisible();
	} finally {
		gate.resolve();
	}
	await page.waitForLoadState('networkidle');
	await expect(names(page)).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'Add household' })).toHaveCount(2);
});

for (const { width, theme } of AUDIT_MATRIX) {
	test(`people and row actions at ${width}px in ${theme} mode`, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		await page.goto('/people');
		const row = page.getByRole('row').filter({ has: page.getByRole('link', { name: longName }) });
		const actions = row.getByRole('button', { name: 'Actions for ' + longName });
		await expect(actions).toBeInViewport({ ratio: 1 });
		await expect(row).toContainText(width === 1280 ? 'Jakarta Pusat' : 'GRII-');
		expect(await auditPage(page)).toEqual([]);
		await page.screenshot({ path: test.info().outputPath('people.png') });
		await actions.click();
		for (const [name, suffix] of [
			['Open', ''],
			['Edit', '/edit']
		]) {
			await expect(page.getByRole('menuitem', { name })).toHaveAttribute(
				'href',
				'/people/' + seed.ids[0] + suffix
			);
		}
		expect(await auditPage(page)).toEqual([]);
	});
}
