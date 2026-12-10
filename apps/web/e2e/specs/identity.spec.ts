import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { nik } from '../support/identity';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
test.beforeAll(async () => {
	mail = await startAuthApi();
});
test.afterAll(async () => mail?.close());

test('saving unrelated edits keeps the identity and replacing it requires a new number', async ({
	page,
	context,
	request
}) => {
	await context.addCookies(await signIn(request, mail));
	const { personId } = await (await request.get('/api/auth/me')).json();
	const path = '/people/' + personId;
	const edit = path + '/edit';
	const stored = '3171000000000001';
	const replacement = nik();
	const masked = '•'.repeat(12);
	const save = page.getByRole('button', { name: 'Save', exact: true });
	const identity = page.getByLabel('Identity number', { exact: true });
	await page.goto(edit);
	await expect(page.getByText('NIK ' + masked + '0001')).toBeVisible();
	expect(await page.content()).not.toContain(stored);
	await page.getByLabel('Nickname (optional)').fill('Edited nickname');
	const patch = page.waitForRequest(
		(req) => req.method() === 'PATCH' && req.url().includes('/api' + path)
	);
	await save.click();
	expect((await patch).postDataJSON()).not.toHaveProperty('identityNumber');
	await expect(page).toHaveURL(new RegExp(path + '$'));
	await expect(page.getByText(masked + '0001')).toBeVisible();

	await page.goto(edit);
	await page.getByRole('button', { name: 'Change', exact: true }).click();
	await expect(identity).toHaveValue('');
	await page.getByRole('radio', { name: 'Passport' }).check();
	await save.click();
	await expect(identity).toHaveAccessibleDescription('This field is required.');
	await page.getByRole('radio', { name: 'NIK', exact: true }).check();
	await identity.fill(replacement);
	await save.click();
	await expect(page).toHaveURL(new RegExp(path + '$'));
	await expect(page.getByText(masked + replacement.slice(-4))).toBeVisible();
	expect(await page.content()).not.toContain(replacement);
	expect(await (await request.get('/api' + path)).text()).not.toContain(replacement);

	await page.goto(edit);
	await page.getByRole('button', { name: 'Remove identity number' }).click();
	const dialog = page.getByRole('alertdialog');
	await dialog.getByRole('button', { name: 'Remove identity number' }).click();
	await save.click();
	await expect(page).toHaveURL(new RegExp(path + '$'));
	expect(await (await request.get('/api' + path)).json()).toMatchObject({ identityMasked: null });
});
