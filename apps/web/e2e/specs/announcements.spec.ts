import { expect, test, type Locator } from '../support/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let branchId: string;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	cookies = await signIn(request, mail);
	const branches = await (await request.get('/api/branches')).json();
	branchId = branches.items.find((branch: { code: string }) => branch.code === 'JKT').id;
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ context, page }) => {
	await context.addCookies(cookies);
	await page.addInitScript((id) => {
		if (localStorage.getItem('grii-branch')) return;
		localStorage.setItem('grii-branch', id);
		localStorage.setItem('grii-branch-name', 'Test branch');
	}, branchId);
});

async function enterDate(field: Locator, start: number, offset: number) {
	const date = new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
	for (const [index, part] of date.split('-').reverse().entries()) {
		const segment = field.nth(start + index);
		await segment.focus();
		await segment.pressSequentially(part);
	}
}

test('an upcoming announcement can be shared, validates HTTPS, and is removable', async ({
	page
}) => {
	await page.goto('/announcements');
	await page.getByRole('button', { name: 'New announcement' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByLabel('Title', { exact: true }).fill('Church prayer meeting');
	await sheet.getByLabel('Announcement text').fill('## Prayer\n\n- Bring a Bible.');
	await enterDate(sheet.getByRole('spinbutton'), 3, 7);
	await enterDate(sheet.getByRole('spinbutton'), 6, 14);
	await sheet.getByLabel('Second branch', { exact: true }).check();
	const link = sheet.getByLabel('Link');
	await link.fill('http://example.test');
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(link).toHaveAttribute('aria-invalid', 'true');
	await link.fill('https://example.test');
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	const row = page.getByRole('button', { name: /Church prayer meeting/ });
	await expect(row).toContainText('Upcoming');
	await expect(row).toContainText('Also on 1 branch');
	await row.click();
	await sheet.getByRole('button', { name: 'Remove announcement' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Remove announcement' }).click();
	await expect(row).toHaveCount(0);
});

for (const { width, theme } of AUDIT_MATRIX) {
	test('announcements at ' + width + 'px in ' + theme, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		await page.goto('/announcements');
		await expect(page.getByText('No announcements yet.')).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		await page.getByRole('button', { name: 'New announcement' }).click();
		await expect(page.getByRole('dialog').getByLabel('Announcement text')).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
	});
}
