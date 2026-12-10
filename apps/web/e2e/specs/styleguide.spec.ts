import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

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
		'Pills',
		'Avatar',
		'Print header',
		'Markdown editor',
		'Markdown view',
		'Photo cropper',
		'Service card',
		'Announcement card',
		'Planning grid'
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

test('the searchable select filters by any part of a name', async ({ page }) => {
	const section = page.locator('#form-pieces');
	await expect(section.getByRole('heading', { name: 'Form pieces' })).toBeVisible();
	const city = section.getByRole('combobox', { name: 'City' }).first();
	await city.fill('jakarta pusat');
	await expect(page.getByRole('option', { name: 'Kota Administrasi Jakarta Pusat' })).toBeVisible();
	await expect(page.getByRole('option', { name: 'Kota Bogor' })).toHaveCount(0);
	await page.getByRole('option', { name: 'Kota Administrasi Jakarta Pusat' }).click();
	await expect(city).toHaveValue('Kota Administrasi Jakarta Pusat');
	await expect(section.getByRole('radio', { name: 'NIK' }).first()).toBeVisible();
});

test('form pieces fit a 360px phone at member density', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 800 });
	const member = page.locator('#form-pieces .density-member');
	await expect(member.getByRole('combobox', { name: 'City' })).toBeVisible();
	const height = await member
		.getByRole('textbox', { name: 'Identity number' })
		.evaluate((input) => input.getBoundingClientRect().height);
	expect(height).toBeGreaterThanOrEqual(48);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('a broken avatar falls back to initials and the bottom bar hides in print', async ({
	page
}) => {
	const avatar = page.locator('#avatar');
	await expect(avatar.getByText('BS', { exact: true }).first()).toBeVisible();
	await expect(avatar.locator('img')).toHaveCount(0);
	const navigation = page.getByRole('navigation', { name: 'Member navigation' });
	await expect(navigation.getByRole('link')).toHaveText(['Home', 'Worship', 'Events', 'Sign in']);
	await page.emulateMedia({ media: 'print' });
	await expect(navigation).toBeHidden();
});

test('camera orientation survives and the square JPEG meets the upload budget', async ({
	page
}) => {
	const fixture = fileURLToPath(new URL('../fixtures/sideways-photo.jpg', import.meta.url));
	const cropper = page.locator('#photo-cropper');
	const [chooser] = await Promise.all([
		page.waitForEvent('filechooser'),
		cropper.getByRole('button', { name: 'Choose photo' }).click({ timeout: 5000 })
	]);
	await chooser.setFiles(fixture);
	await expect(cropper.locator('canvas')).toBeVisible();
	await expect(cropper.locator('canvas')).toHaveAttribute('data-source-size', '3000×4000');
	await cropper.getByRole('button', { name: 'Use photo' }).click();
	await expect(cropper.getByText('JPEG · 512 × 512')).toBeVisible();
	const bytes = Number(
		await cropper.locator('[data-photo-bytes]').getAttribute('data-photo-bytes')
	);
	expect(bytes).toBeGreaterThan(0);
	expect(bytes).toBeLessThan(300_000);
});

test('an 8,000-word summary pasted from Word wraps at 200% text size', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 850 });
	await page.addStyleTag({ content: 'html { font-size: 200% }' });
	const editor = page.locator('#markdown-editor');
	const field = editor.getByRole('textbox', { name: 'Sermon summary' });
	await field.fill('');
	await field.evaluate((input) => {
		const clipboardData = new DataTransfer();
		clipboardData.setData(
			'text/html',
			`<p class="MsoNormal">${'grace '.repeat(7999)}</p><ul><li>peace</li></ul>`
		);
		input.dispatchEvent(
			new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
		);
	});
	await expect(field).toHaveValue(/\n\n- peace$/);
	await editor.getByRole('button', { name: 'Preview' }).click();
	await expect(editor.locator('li')).toHaveText('peace');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

for (const width of [375, 1280]) {
	test(`schedule examples wrap and the date stays sticky at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 850 });
		const card = page.locator('#service-card');
		await expect(card.getByText(/08:00–10:00/)).toBeVisible();
		const frame = page.locator('#grid-cell [data-planning-grid]');
		await expect(frame.locator('tbody tr')).toHaveCount(13);
		await expect(frame.locator('thead th')).toHaveCount(8);
		expect(await frame.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
		const date = frame.getByRole('rowheader').first();
		await expect(date).toHaveCSS('position', 'sticky');
		const pinned = await date.evaluate((el) => el.getBoundingClientRect().left);
		await frame.evaluate((el) => (el.scrollLeft = 220));
		expect(await date.evaluate((el) => el.getBoundingClientRect().left)).toBeCloseTo(pinned, 0);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
			width
		);
	});
}
