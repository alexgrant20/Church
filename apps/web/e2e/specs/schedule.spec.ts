import { fillDate } from '../support/date-field';
import { expect, test, type APIRequestContext, type Page } from '../support/test';
import { branchEmail } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let branchId: string;
let admin: APIRequestContext;
let branchAdmin: APIRequestContext;
let branchCookies: typeof cookies;
const template = {
	name: 'Sunday service',
	weekday: 0,
	startTime: '08:00',
	durationMinutes: 120,
	language: 'en',
	location: 'Main hall'
};

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	admin = await playwright.request.newContext({ baseURL });
	branchAdmin = await playwright.request.newContext({ baseURL });
	cookies = await signIn(admin, mail);
	branchCookies = await signIn(branchAdmin, mail, branchEmail);
	const branches = await (await admin.get('/api/branches')).json();
	branchId = branches.items.find((branch: { code: string }) => branch.code === 'JKT').id;
});
test.afterAll(async () => {
	await admin?.dispose();
	await branchAdmin?.dispose();
	await mail?.close();
});
test.beforeEach(async ({ context, page }) => {
	await context.addCookies(cookies);
	await page.addInitScript((id) => {
		if (localStorage.getItem('grii-branch')) return;
		localStorage.setItem('grii-branch', id);
		localStorage.setItem('grii-branch-name', 'Test branch');
	}, branchId);
});

async function openGrid(page: Page) {
	await page.goto('/services');
	return page.getByRole('region', { name: 'Planning grid' });
}

test('a template creates thirteen speaker slots', async ({ page }) => {
	await page.goto('/services/templates');
	await page.getByRole('button', { name: 'New template' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByLabel('Service name').fill(template.name);
	await fillDate(sheet, 'Start time', template.startTime);
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(sheet).toBeHidden();
	const grid = await openGrid(page);
	await expect(grid.getByRole('button', { name: /Add speaker/ })).toHaveCount(13);
	const templates = await (
		await admin.get('/api/branches/' + branchId + '/service-templates')
	).json();
	expect((await admin.delete('/api/service-templates/' + templates.items[0].id)).ok()).toBe(true);
});

for (const { width, theme } of AUDIT_MATRIX) {
	test('the planning grid and templates at ' + width + 'px in ' + theme, async ({ page }) => {
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		const ids = [];
		for (let i = 0; i < 9; i++) {
			const response = await admin.post('/api/branches/' + branchId + '/service-templates', {
				data: { ...template, name: template.name + ' ' + i }
			});
			expect(response.ok()).toBe(true);
			ids.push((await response.json()).id);
		}
		try {
			const grid = await openGrid(page);
			await expect(grid.getByRole('columnheader')).toHaveCount(10);
			const date = grid.getByRole('rowheader').first();
			const before = (await date.boundingBox())!.x;
			await grid.evaluate((element) => {
				element.scrollLeft = element.scrollWidth;
			});
			expect((await date.boundingBox())!.x).toBeCloseTo(before, 0);
			expect(await grid.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(
				true
			);
			await expect(page.getByRole('button', { name: 'Publish 0 services' })).toBeInViewport();
			expect(await auditPage(page)).toEqual([]);
			await page.screenshot({ path: test.info().outputPath('planning-grid.png') });
			await page.getByRole('button', { name: 'New service' }).click();
			await expect(page.getByRole('dialog').getByLabel('Service name')).toBeVisible();
			expect(await auditPage(page)).toEqual([]);
			await page.goto('/services/templates');
			await expect(page.getByRole('button', { name: /Sunday service 0/ })).toBeVisible();
			expect(await auditPage(page)).toEqual([]);
			await page.getByRole('button', { name: /Sunday service 0/ }).click();
			await expect(page.getByRole('dialog').getByLabel('Service name')).toBeVisible();
			expect(await auditPage(page)).toEqual([]);
		} finally {
			for (const id of ids) await admin.delete('/api/service-templates/' + id);
		}
	});
}

test('publishes four services, reports a cross-branch clash, opens a joint service and removes a date', async ({
	page
}) => {
	const branches = await (await admin.get('/api/branches')).json();
	const second = branches.items.find((branch: { code: string }) => branch.code === 'SBY');
	const { personId } = await (await branchAdmin.get('/api/auth/me')).json();
	const grant = await admin.post('/api/staff', {
		data: { personId, email: branchEmail, role: 'pastor', branchId: second.id }
	});
	expect(grant.ok()).toBe(true);
	const { id: templateId } = await (
		await admin.post('/api/branches/' + branchId + '/service-templates', { data: template })
	).json();
	const grid = await openGrid(page);
	const add = grid.getByRole('button', { name: /Add speaker/ });
	for (let index = 0; index < 4; index++) {
		await add.first().click();
		const sheet = page.getByRole('dialog');
		if (index === 3) {
			await sheet.getByLabel('Visiting Speaker', { exact: true }).check();
			await sheet.getByLabel('Visiting Speaker name').fill('Jordan Visitor');
		} else {
			await sheet.getByRole('combobox', { name: 'Speaker', exact: true }).fill('Branch staff');
			await sheet.getByRole('option', { name: /Branch staff/ }).click();
		}
		await sheet.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(sheet).toBeHidden();
		await expect(
			page.getByRole('button', {
				name: index === 0 ? 'Publish 1 service' : `Publish ${index + 1} services`
			})
		).toBeEnabled();
	}
	const services = await (
		await admin.get(
			'/api/branches/' +
				branchId +
				'/services?from=' +
				new Date().toISOString().slice(0, 10) +
				'&to=' +
				new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10)
		)
	).json();
	const first = services.items.find(
		(item: { templateId: string }) => item.templateId === templateId
	);
	const date = new Intl.DateTimeFormat('sv-SE', {
		dateStyle: 'short',
		timeZone: 'Asia/Jakarta'
	}).format(new Date(first.startsAt));
	const [overlap] = await Promise.all([
		branchAdmin.post('/api/branches/' + second.id + '/services', {
			data: { ...template, date, endTime: '10:00', speakerPersonId: personId }
		}),
		page.getByRole('button', { name: 'Publish 4 services' }).click()
	]);
	expect(overlap.status()).toBe(409);
	await expect(grid.getByText('Published', { exact: true })).toHaveCount(4);
	await expect(page.getByRole('button', { name: 'Publish 0 services' })).toBeDisabled();

	await page.context().addCookies(branchCookies);
	await page.reload();
	await page.getByRole('button', { name: 'New service' }).click();
	const sheet = page.getByRole('dialog');
	await sheet.getByLabel('Service name').fill('Overlapping service');
	const dateParts = date.split('-');
	for (const index of [0, 1, 2]) {
		const part = sheet.getByRole('spinbutton').nth(index);
		await part.focus();
		await part.pressSequentially(dateParts[2 - index]);
	}
	await sheet.getByRole('combobox', { name: 'Speaker', exact: true }).fill('Branch staff');
	await sheet.getByRole('option', { name: /Branch staff/ }).click();
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(
		sheet.getByText(/Already speaking at Test branch · Sunday service · 08:00/)
	).toBeVisible();
	await sheet.getByRole('button', { name: 'Close' }).click();

	await page.context().addCookies(cookies);
	await page.reload();
	await page.getByRole('combobox', { name: 'Branch' }).last().click();
	await page.getByRole('option', { name: 'Test branch', exact: true }).click();
	await page.getByRole('button', { name: 'New service' }).click();
	await sheet.getByLabel('Service name').fill('Joint worship');
	await sheet.getByLabel('Visiting Speaker', { exact: true }).check();
	await sheet.getByLabel('Visiting Speaker name').fill('Joint speaker');
	await sheet.getByLabel('Second branch', { exact: true }).check();
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(sheet).toBeHidden();
	await page.context().addCookies(branchCookies);
	await page.reload();
	const jointColumn = grid.getByRole('columnheader', { name: /Joint worship/ });
	await expect(jointColumn).toBeVisible();
	await grid.getByRole('button', { name: /Joint speaker/ }).click();
	await expect(sheet.getByText('Hosted by Test branch')).toBeVisible();
	await expect(sheet.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0);
	await sheet.getByRole('button', { name: 'Close' }).click();

	await page.context().addCookies(cookies);
	await page.reload();
	await page.getByRole('combobox', { name: 'Branch' }).last().click();
	await page.getByRole('option', { name: 'Test branch', exact: true }).click();
	await add.first().click();
	await sheet.getByRole('button', { name: 'Remove this date' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Remove this date' }).click();
	await expect(add).toHaveCount(8);
	await page.reload();
	await expect(add).toHaveCount(8);
	await admin.delete('/api/service-templates/' + templateId);
});
