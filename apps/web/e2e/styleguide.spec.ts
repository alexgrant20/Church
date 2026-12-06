import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('/styleguide');
	await page.getByRole('heading', { name: 'Component styleguide' }).waitFor();
});

test('the styleguide shows every component section', async ({ page }) => {
	for (const name of [
		'Buttons',
		'Fields',
		'Date field',
		'Select',
		'Radio group',
		'Dialogs',
		'Sheet',
		'Toasts',
		'Menu',
		'Tabs',
		'Table',
		'States',
		'Pills'
	]) {
		await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
	}
});

test('field errors are associated and loading preserves button width', async ({ page }) => {
	const primary = page.getByRole('button', { name: 'Primary', exact: true });
	const preview = page.getByRole('combobox', { name: 'Preview state' });
	await primary.waitFor();
	await page.evaluate(() => document.fonts.ready);
	const width = await primary.evaluate((button) => button.getBoundingClientRect().width);
	await preview.click();
	await page.getByRole('option', { name: 'Loading', exact: true }).click();
	await expect(primary).toBeDisabled();
	await expect(primary).toHaveAttribute('aria-busy', 'true');
	expect(await primary.evaluate((button) => button.getBoundingClientRect().width)).toBe(width);

	await preview.click();
	await page.getByRole('option', { name: 'Error', exact: true }).click();
	const name = page.getByRole('textbox', { name: 'Full name', exact: true });
	await expect(name).toHaveAttribute('aria-invalid', 'true');
	await expect(name).toHaveAccessibleDescription(/Enter a full name/);
});

test('the phone dialog saves the sample name and Escape dismisses its confirmation', async ({
	page
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await page.getByRole('button', { name: 'Edit name' }).click();
	const form = page.getByRole('dialog', { name: 'Edit name' });
	await form.getByRole('textbox', { name: 'Full name' }).fill('Maria Santoso');
	await form.getByRole('button', { name: 'Save' }).click();
	const remove = page.getByRole('button', { name: 'Remove person', exact: true });
	await remove.click();
	const confirmation = page.getByRole('alertdialog', { name: 'Remove Maria Santoso?' });
	await expect(confirmation).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(confirmation).toBeHidden();
	await expect(remove).toBeFocused();
});
