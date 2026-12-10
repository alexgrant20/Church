import { expect, test } from '@playwright/test';
import { branchEmail, password } from '../support/auth-account';
import { readCode, signIn, startAuthApi } from '../support/auth-mail';
import { seedPeople } from '../support/people-list-fixture';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
const pastorEmail = 'pastor@example.test';

let people: Awaited<ReturnType<typeof seedPeople>>;
test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	people = await seedPeople(request);
});
test.afterAll(async () => mail?.close());

test('a superadmin grants Pastor and that pastor lands on My services', async ({
	page,
	context,
	request
}) => {
	await context.addCookies(await signIn(request, mail));
	await page.goto('/staff');
	await page.getByRole('button', { name: 'Grant role' }).click();
	const form = page.getByRole('dialog');
	await form.getByRole('combobox', { name: 'Person', exact: true }).fill('Santoso');
	await page.getByRole('option', { name: /Budi Santoso/ }).click();
	await form.getByLabel('Login email').fill(pastorEmail);
	await form.getByRole('radio', { name: 'Pastor' }).check();
	await form.getByRole('combobox', { name: 'Branch', exact: true }).click();
	await page.getByRole('option', { name: 'Test branch', exact: true }).click();
	await form.getByRole('button', { name: 'Grant role' }).click();
	await expect(page.getByRole('row').filter({ hasText: pastorEmail })).toContainText(
		'Pastor · JKT'
	);
	expect((await request.post('/api/auth/password', { data: { email: pastorEmail } })).ok()).toBe(
		true
	);
	expect(
		(
			await request.post('/api/auth/password/verify', {
				data: { code: await readCode(mail, pastorEmail), password }
			})
		).ok()
	).toBe(true);
	await context.clearCookies();
	await page.goto('/login');
	await page.getByLabel('Email').fill(pastorEmail);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByLabel('Email code').fill(await readCode(mail, pastorEmail));
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page).toHaveURL(/\/my-services$/);
});

test('a pastor writes and previews a cross-branch summary and has read-only register access', async ({
	page,
	context,
	request
}) => {
	await signIn(request, mail);
	const { ids } = people;
	const recipient = 'summary-pastor@example.test';
	const branchPage = await (await request.get('/api/branches')).json();
	const host = branchPage.items.find((branch: { code: string }) => branch.code === 'SBY');
	const serving = branchPage.items.find((branch: { code: string }) => branch.code === 'TST');
	expect(
		(
			await request.post('/api/staff', {
				data: {
					personId: ids[2],
					email: recipient,
					role: 'pastor',
					branchId: serving.id
				}
			})
		).ok()
	).toBe(true);
	expect((await request.post('/api/auth/password', { data: { email: recipient } })).ok()).toBe(
		true
	);
	expect(
		(
			await request.post('/api/auth/password/verify', {
				data: { code: await readCode(mail, recipient), password }
			})
		).ok()
	).toBe(true);
	const starts = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
	const response = await request.post('/api/branches/' + host.id + '/services', {
		data: {
			name: 'Evening worship',
			date: starts,
			startTime: '18:00',
			endTime: '19:00',
			language: 'en',
			speakerPersonId: ids[2]
		}
	});
	expect(response.ok()).toBe(true);
	const { id } = await response.json();
	expect(
		(
			await request.post('/api/branches/' + host.id + '/services/publish', { data: { ids: [id] } })
		).ok()
	).toBe(true);
	await context.addCookies(await signIn(request, mail, recipient));
	await page.goto('/my-services');
	const row = page.getByRole('link', { name: /Evening worship/ });
	await expect(row).toContainText('Second branch');
	await expect(row).toContainText('Summary missing');
	for (const { width, theme } of AUDIT_MATRIX) {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
		expect(await auditPage(page)).toEqual([]);
		await page.screenshot({ path: test.info().outputPath(`my-services-${width}-${theme}.png`) });
	}
	await row.click();
	await expect(page.getByLabel('Sermon summary')).toBeVisible();
	for (const { width, theme } of AUDIT_MATRIX) {
		await page.setViewportSize({ width, height: 900 });
		await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
		await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
		expect(await auditPage(page)).toEqual([]);
		await page.screenshot({ path: test.info().outputPath(`sermon-editor-${width}-${theme}.png`) });
	}
	await page.getByLabel('Sermon title').fill('Hope in Christ');
	await page.getByLabel('Bible passage').fill('Romans 5');
	const summary = page.getByLabel('Sermon summary');
	await summary.fill('## Hope\n\n- Rejoice in hope');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText('Saved — visible on the bulletin')).toBeVisible();
	await page.reload();
	await expect(summary).toHaveValue('## Hope\n\n- Rejoice in hope');
	await page.getByRole('button', { name: 'Preview', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Hope' })).toBeVisible();
	await expect(page.getByRole('listitem').filter({ hasText: 'Rejoice in hope' })).toBeVisible();
	await page.getByRole('button', { name: 'Preview', exact: true }).click();
	await summary.fill('Unsaved text');
	await page.getByRole('link', { name: 'People', exact: true }).click();
	const discard = page.getByRole('alertdialog', { name: 'Discard changes?' });
	await expect(discard).toBeVisible();
	await discard.getByRole('button', { name: 'Cancel' }).click();
	await expect(summary).toHaveValue('Unsaved text');
	await page.getByRole('link', { name: 'People', exact: true }).click();
	await discard.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL(/\/people$/);
	await page.goto('/people/' + ids[2]);
	await expect(page.getByRole('heading', { name: 'Person 1' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Change photo' })).toHaveCount(0);
	await page.goto('/people/' + ids[2] + '/edit');
	await expect(page.getByRole('alert')).toHaveText('The person could not be found.');
});

test('a branch admin crops and removes a person photo', async ({ page, context, request }) => {
	await context.addCookies(await signIn(request, mail, branchEmail));
	const actor = await (await request.get('/api/auth/me')).json();
	await page.goto('/people/' + actor.personId);
	await page.getByRole('button', { name: 'Change photo' }).click();
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Choose photo' }).click();
	await (await chooser).setFiles('e2e/fixtures/sideways-photo.jpg');
	await page.getByRole('button', { name: 'Use photo' }).click();
	const avatar = page.locator('main header img[alt=""]');
	await expect(avatar).toBeVisible();
	await page.reload();
	await expect(avatar).toBeVisible();
	await page.getByRole('button', { name: 'Remove photo' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Remove photo' }).click();
	await expect(avatar).toHaveCount(0);
});
