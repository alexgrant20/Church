import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';

import { seedMemberFamily, signInWithForm } from '../support/member';
import { branchId, seedAnnouncement, seedService } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
test.beforeAll(async () => {
	mail = await startAuthApi();
});
test.afterAll(async () => {
	await mail?.close();
});

test('a guest chooses a church and a shared bulletin changes that choice', async ({
	page,
	request
}) => {
	await page.goto('/');
	await expect(page).toHaveURL(/choose-church\?next=\/$/);
	await page.getByLabel('Search churches').fill('JKT');
	await page.getByRole('button', { name: 'Test branch' }).click();
	await expect(page).toHaveURL(/\/$/);
	await expect(page.locator('header')).toContainText('Test branch');
	await page.getByRole('link', { name: 'Events', exact: true }).click();
	await page.getByRole('link', { name: 'Change church' }).click();
	await page.getByRole('button', { name: 'Test branch' }).click();
	await expect(page).toHaveURL(/\/events$/);
	const bulletin = await request.get('/api/public/branches/SBY/bulletin');
	expect(bulletin.ok(), await bulletin.text()).toBe(true);
	await page.goto('/bulletin/SBY');
	await expect(page.getByRole('heading', { name: 'Bulletin' })).toBeVisible();
	await expect(page.getByRole('banner')).toContainText('Second branch');
	await page.getByRole('link', { name: 'Home', exact: true }).click();
	await expect(page.getByRole('banner')).toContainText('Second branch');
});

test('Home shows the next service, bulletin titles and latest sermon summary', async ({
	page,
	request
}) => {
	await signIn(request, mail);
	const branch = await branchId(request);
	await seedService(request, branch, { name: 'Evening worship', days: 1 });
	await seedService(request, branch, {
		name: 'Earlier worship',
		days: -1,
		sermon: {
			title: 'Peace in Christ',
			body: 'Christ gives peace to a troubled people.'
		}
	});
	await seedAnnouncement(request, branch, 'Choir rehearsal');
	await seedAnnouncement(request, branch, 'Prayer meeting');
	await page.addInitScript(() => localStorage.setItem('grii.branch', 'JKT'));
	await page.goto('/');
	for (const text of [
		'Evening worship',
		'Choir rehearsal',
		'Prayer meeting',
		'Peace in Christ',
		'Christ gives peace to a troubled people.'
	]) {
		await expect(page.getByText(text, { exact: true })).toBeVisible();
	}
});

test('an empty church shows three empty states on Home', async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('grii.branch', 'SBY'));
	await page.goto('/');
	for (const text of [
		'No services published yet for this week.',
		'No announcements this week.',
		'No sermon summaries yet.'
	]) {
		await expect(page.getByText(text)).toBeVisible();
	}
	await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a member lands on their Home Branch despite a saved guest choice', async ({
	page,
	request
}) => {
	await signIn(request, mail);
	const branch = await branchId(request);
	await seedService(request, branch, {
		name: 'Member church service',
		days: 1,
		startTime: '06:00',
		endTime: '07:00'
	});
	const family = await seedMemberFamily(request, mail, branch);
	await page.addInitScript(() => localStorage.setItem('grii.branch', 'SBY'));
	await signInWithForm(page, mail, family.emails.parent);
	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('banner')).toContainText('Test branch');
	await expect(page.getByRole('link', { name: 'Change church' })).toHaveCount(0);
	await expect(page.getByText('Member church service', { exact: true })).toBeVisible();
});
