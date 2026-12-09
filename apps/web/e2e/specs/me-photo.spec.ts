import { expect, test, type Locator, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedMemberFamily } from '../support/member';
import { branchId } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let family: Awaited<ReturnType<typeof seedMemberFamily>>;
let member: Awaited<ReturnType<typeof signIn>>;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	family = await seedMemberFamily(request, mail, await branchId(request));
	member = await signIn(request, mail, family.emails.parent);
});
test.afterAll(async () => {
	await mail?.close();
});

test.beforeEach(async ({ page, context }) => {
	await context.addCookies(member);
	await page.goto('/me');
});

const photo = fileURLToPath(new URL('../fixtures/sideways-photo.jpg', import.meta.url));

async function crop(
	page: Page,
	trigger: Locator,
	file: Parameters<import('@playwright/test').FileChooser['setFiles']>[0] = photo
) {
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Change photo' });
	const [chooser] = await Promise.all([
		page.waitForEvent('filechooser'),
		dialog.getByRole('button', { name: 'Choose photo' }).click()
	]);
	await chooser.setFiles(file);
	return dialog;
}

test('a member uploads and removes their profile photo', async ({ page }) => {
	const profile = page.getByRole('region', { name: 'Profile' });
	const change = profile.getByRole('button', { name: 'Change photo' });
	const dialog = await crop(page, change);
	await dialog.getByRole('button', { name: 'Use photo' }).click();
	await expect(page.getByText('Your photo is updated')).toBeVisible();
	await expect(profile.locator('img')).toBeVisible();
	await page.reload();
	await expect(profile.locator('img')).toBeVisible();
	await change.click();
	await page.getByRole('dialog').getByRole('button', { name: 'Remove photo' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'Remove photo' }).click();
	await expect(profile.locator('img')).toHaveCount(0);
});

test('an adult can change a child’s photo and sees no photo action for their spouse', async ({
	page
}) => {
	const [, spouse, child] = family.names;
	const card = (name: string) => page.getByRole('listitem').filter({ hasText: name });
	await expect(card(spouse).getByRole('button', { name: 'Change photo' })).toHaveCount(0);
	const dialog = await crop(page, card(child).getByRole('button', { name: 'Change photo' }));
	await dialog.getByRole('button', { name: 'Use photo' }).click();
	await expect(card(child).locator('img')).toBeVisible();
});

test('a six-megabyte photo is rejected before any upload', async ({ page }) => {
	let uploads = 0;
	page.on('request', (request) => {
		if (request.method() === 'PUT') uploads++;
	});
	const dialog = await crop(
		page,
		page.getByRole('region', { name: 'Profile' }).getByRole('button', { name: 'Change photo' }),
		{
			name: 'large.jpg',
			mimeType: 'image/jpeg',
			buffer: Buffer.alloc(6_000_000)
		}
	);
	await expect(dialog.getByText('Choose a photo under 5 MB.')).toBeVisible();
	expect(uploads).toBe(0);
});

test('an interrupted upload keeps the crop and can be retried', async ({ page }) => {
	await page.route('**/api/people/' + family.ids.parent.id + '/photo', (route) => route.abort(), {
		times: 1
	});
	const profile = page.getByRole('region', { name: 'Profile' });
	const dialog = await crop(page, profile.getByRole('button', { name: 'Change photo' }));
	const zoom = dialog.getByRole('slider', { name: 'Zoom' });
	await zoom.fill('2');
	await dialog.getByRole('button', { name: 'Use photo' }).click();
	await expect(dialog.getByText('Upload failed.')).toBeVisible();
	await expect(zoom).toHaveValue('2');
	await expect(dialog.locator('canvas')).toBeVisible();
	await dialog.getByRole('button', { name: 'Retry' }).click();
	await expect(profile.locator('img')).toBeVisible();
});
