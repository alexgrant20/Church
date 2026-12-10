import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedEvent } from '../support/events';
import { auditPage, AUDIT_MATRIX } from '../support/style-audit';
import { branchId } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let membersEvent: string;
let counterEvent: string;
test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const branch = await branchId(request);
	await seedEvent(request, branch, { title: 'Later fellowship', days: 8 });
	await seedEvent(request, branch, { title: 'Community concert', days: 3 });
	membersEvent = (
		await seedEvent(request, branch, {
			title: 'Members retreat',
			days: 4,
			fields: { audience: 'members' }
		})
	).id;
	const currency = await request.put('/api/settings/payments.currency', {
		data: { branchId: branch, value: 'SGD' }
	});
	expect(currency.ok(), await currency.text()).toBe(true);
	const instructions = await request.put('/api/settings/payments.counterInstructions', {
		data: { branchId: branch, value: '**Register at the church counter on Sunday.**' }
	});
	expect(instructions.ok(), await instructions.text()).toBe(true);
	counterEvent = (
		await seedEvent(request, branch, { title: 'Counter seminar', days: 5, price: 2500 })
	).id;
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => localStorage.setItem('grii.branch', 'JKT'));
});

test('guest finds published events and can sign in for a members-only event', async ({ page }) => {
	await page.goto('/');
	const tab = page.getByRole('navigation').getByRole('link', { name: 'Events', exact: true });
	await tab.click();
	await expect(tab).toHaveAttribute('aria-current', 'page');
	await expect(page.getByRole('link', { name: /Community concert/ })).toBeVisible();
	await page.getByRole('link', { name: /Members retreat/ }).click();
	await expect(page.getByRole('link', { name: 'Sign in to book' })).toBeVisible();
});

test('a paid SGD event gives the counter instructions', async ({ page }) => {
	await page.goto('/events/' + counterEvent);
	await expect(page.getByText('Register at the church counter on Sunday.')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Book', exact: true })).toHaveCount(0);
	await expect(page.getByText(/25\.00/)).toBeVisible();
});

test('Home shows the earliest three events', async ({ page }) => {
	await page.goto('/');
	const section = page.getByRole('region', { name: 'Upcoming events' });
	const events = section.getByRole('link', {
		name: /Community concert|Members retreat|Counter seminar|Later fellowship/
	});
	await expect(events).toHaveCount(3);
	await expect(events.nth(0)).toContainText('Community concert');
	await expect(events.nth(1)).toContainText('Members retreat');
	await expect(events.nth(2)).toContainText('Counter seminar');
	await expect(section.getByRole('link', { name: 'See all' })).toHaveAttribute('href', '/events');
});

for (const { theme, width } of AUDIT_MATRIX) {
	test(`events list and detail pass the style audit in ${theme} at ${width}px`, async ({
		page
	}) => {
		await page.emulateMedia({ colorScheme: theme });
		await page.setViewportSize({ width, height: 800 });
		for (const [path, title] of [
			['/events', 'Events'],
			['/events/' + membersEvent, 'Members retreat']
		]) {
			await page.goto(path);
			await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
			expect(await auditPage(page)).toEqual([]);
			await page.addStyleTag({ content: 'html { font-size: 200%; }' });
			expect(await auditPage(page)).toEqual([]);
		}
	});
}
