import { expect, test, type Page } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { createSampleFamilies } from '../support/sample-families';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let routes: string[];
let personPath: string;
let memberRoutes: string[];

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	cookies = await signIn(request, mail);
	const branchId = (await (await request.get('/api/branches')).json()).items[0].id;
	const [household] = await createSampleFamilies(request, branchId);
	const person = household.people[0].id;
	personPath = '/people/' + person;
	routes = [
		'/people',
		'/people/new',
		personPath,
		personPath + '/edit',
		'/households/' + household.id + '/add?from=' + person,
		'/branches',
		'/branches/new',
		'/branches/' + branchId,
		'/staff'
	];
	// Staff are people too, so their own household opens every member screen.
	const self = (await (await request.get('/api/auth/me')).json()).personId;
	const link = await request.get(`/api/branches/${branchId}/registration-link`);
	memberRoutes = [
		'/me',
		'/me/people/' + self,
		'/me/people/' + self + '/edit',
		'/me/people/' + self + '/email',
		'/me/add',
		'/register/' + (await link.json()).token,
		'/login-request'
	];
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ context }) => context.addCookies(cookies));

async function open(page: Page, path: string) {
	await page.goto(path);
	await page.waitForLoadState('networkidle');
	await expect(page.locator('h1').first()).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);
}

function overflowing() {
	const found: string[] = [];
	const selector = 'p, h1, h2, h3, h4, label, a, button, td, th, li, dt, dd, legend, [role="tab"]';
	for (const element of document.querySelectorAll<HTMLElement>(selector)) {
		const style = getComputedStyle(element);
		// Truncation with an ellipsis is the intended way to fit long names.
		if (!element.clientWidth || style.textOverflow === 'ellipsis') continue;
		if (element.scrollWidth > element.clientWidth + 1)
			found.push(`${element.tagName.toLowerCase()} "${element.textContent?.trim().slice(0, 40)}"`);
	}
	if (document.documentElement.scrollWidth > innerWidth) found.push('page scrolls sideways');
	return found;
}

for (const { theme, width } of AUDIT_MATRIX) {
	test(`every staff screen passes the style audit at ${width}px in ${theme} mode`, async ({
		page
	}) => {
		await page.emulateMedia({ colorScheme: theme });
		await page.setViewportSize({ width, height: 812 });
		for (const path of routes) {
			await open(page, path);
			await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
			expect(await auditPage(page), path).toEqual([]);
		}
	});
}

test('every staff screen reflows at 200% text size', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 812 });
	for (const path of routes) {
		await open(page, path);
		await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
		expect(await page.evaluate(overflowing), path).toEqual([]);
	}
});

test('screenshots of the people screens', async ({ page }) => {
	const shots = [
		{ theme: 'light', width: 1280 },
		{ theme: 'dark', width: 1280 },
		{ theme: 'light', width: 375 }
	] as const;
	for (const { theme, width } of shots) {
		await page.emulateMedia({ colorScheme: theme });
		await page.setViewportSize({ width, height: 812 });
		for (const [name, path] of [
			['people', '/people'],
			['person', personPath],
			['new', '/people/new']
		]) {
			await open(page, path);
			await page.screenshot({ path: `e2e/screens/${name}-${width}-${theme}.png`, fullPage: true });
		}
	}
});

for (const { theme, width } of [...AUDIT_MATRIX, { theme: 'light', width: 390 }] as const) {
	test(`every member screen passes the style audit at ${width}px in ${theme} mode`, async ({
		page
	}) => {
		await page.emulateMedia({ colorScheme: theme });
		await page.setViewportSize({ width, height: 812 });
		for (const path of memberRoutes) {
			await open(page, path);
			expect(await auditPage(page), path).toEqual([]);
		}
	});
}

test('every member screen reflows at 360px with 200% text size', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 812 });
	for (const path of memberRoutes) {
		await open(page, path);
		await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
		expect(await page.evaluate(overflowing), path).toEqual([]);
	}
});
