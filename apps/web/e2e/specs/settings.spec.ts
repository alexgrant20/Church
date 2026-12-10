import { expect, test } from '@playwright/test';
import { branchEmail } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { phase3Family } from '../support/phase-3';
import { branchId } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
test.beforeAll(async () => {
	mail = await startAuthApi();
});
test.afterAll(async () => mail?.close());

test('a branch admin saves and resets check-in minutes against the current fallback', async ({
	page,
	request
}) => {
	await signIn(page.request, mail, branchEmail);
	await signIn(request, mail);
	await page.goto('/settings');
	const panel = page.getByRole('region', { name: 'Check-in minutes' });
	const input = panel.getByLabel('Check-in minutes', { exact: true });
	const save = panel.getByRole('button', { name: 'Save', exact: true });
	const reset = panel.getByRole('button', { name: 'Reset', exact: true });
	await expect(input).toHaveValue('60');
	await input.fill('90');
	await save.click();
	await expect(panel.getByText('Branch', { exact: true })).toBeVisible();
	await reset.click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Reset', exact: true }).click();
	await expect(input).toHaveValue('60');
	await expect(panel.getByText('Default', { exact: true })).toBeVisible();
	const church = await request.put('/api/settings/checkIn.opensMinutes', {
		data: { branchId: null, value: 75 }
	});
	expect(church.ok(), await church.text()).toBe(true);
	await input.fill('90');
	await save.click();
	await expect(panel.getByText('Branch', { exact: true })).toBeVisible();
	await reset.click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Reset', exact: true }).click();
	await expect(input).toHaveValue('75');
	await expect(panel.getByText('Church-wide', { exact: true })).toBeVisible();
});

test('a payment account never echoes its server key and a blank update preserves it', async ({
	page
}) => {
	await signIn(page.request, mail);
	await page.goto('/settings/payment-accounts');
	const key = 'fixture-Midtrans-server-1a2b';
	const server = page.getByLabel('Server key', { exact: true });
	await expect(server).toBeVisible();
	await server.fill(key);
	await page.getByLabel('Client key', { exact: true }).fill('fixture-client');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText('Set · ends in 1a2b', { exact: true })).toBeVisible();
	await expect(server).toHaveValue('');
	expect(await page.content()).not.toContain(key);
	expect(await (await page.request.get('/api/payment-accounts')).text()).not.toContain(key);
	await page.getByRole('checkbox', { name: 'Production', exact: true }).check();
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect
		.poll(async () => (await (await page.request.get('/api/payment-accounts')).json())[0])
		.toMatchObject({ isProduction: true, serverKeyLast4: '1a2b' });
	await page.reload();
	await expect(page.getByRole('checkbox', { name: 'Production', exact: true })).toBeChecked();
	await expect(server).toHaveValue('');
});

test('a branch admin can add and remove an usher in their branch', async ({ page }) => {
	await signIn(page.request, mail, branchEmail);
	await phase3Family(page.request, await branchId(page.request, 'SBY'), ['Usher Candidate']);
	await page.goto('/ushers');
	const add = page.getByRole('button', { name: 'Add usher', exact: true });
	await expect(add).toBeVisible();
	await add.click();
	const sheet = page.getByRole('dialog');
	await sheet.getByRole('combobox', { name: 'Person', exact: true }).fill('Usher Candidate');
	await page.getByRole('option', { name: /Usher Candidate/ }).click();
	await sheet.getByLabel('Login email').fill('new-usher@example.test');
	await sheet.getByRole('button', { name: 'Add usher', exact: true }).click();
	const row = page.getByRole('listitem').filter({ hasText: 'Usher Candidate' });
	await expect(row).toBeVisible();
	await row.getByRole('button', { name: 'Remove usher', exact: true }).click();
	await page
		.getByRole('alertdialog')
		.getByRole('button', { name: 'Remove usher', exact: true })
		.click();
	await expect(row).toHaveCount(0);
});
