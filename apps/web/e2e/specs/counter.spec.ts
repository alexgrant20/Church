import { expect, test, type Page } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedEvent } from '../support/events';
import { phase3Family } from '../support/phase-3';
import { branchId } from '../support/worship';
import { apiJson, eventTicket, staffCookies } from '../support/staff-events';
import { auditPage } from '../support/style-audit';

test.use({ viewport: { width: 360, height: 800 } });

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let usher: Awaited<ReturnType<typeof signIn>>;
let admin: Awaited<ReturnType<typeof signIn>>;
let eventId: string;
let fullId: string;

test.beforeAll(async ({ request, playwright, baseURL }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const kg = await branchId(request, 'JKT');
	const pi = await branchId(request, 'SBY');
	await phase3Family(request, pi, ['Irene Counterfamily', 'Jo Counterfamily']);
	const event = await seedEvent(request, kg, {
		title: 'Counter retreat',
		fields: { audience: 'members', oneBookingPerPerson: false },
		price: 950000
	});
	eventId = event.id;
	const start = new Date(Date.now() + 20 * 60_000).toISOString();
	await apiJson(
		await request.patch('/api/event-parts/sessions/' + event.sessionId, {
			data: { startsAt: start }
		})
	);
	const full = await seedEvent(request, kg, {
		title: 'Counter full',
		fields: { quota: 1 },
		price: 950000
	});
	fullId = full.id;
	const login = await playwright.request.newContext({ baseURL });
	try {
		usher = await staffCookies(request, login, mail, kg, 'usher', 'counter-usher@example.test');
		admin = await staffCookies(
			request,
			login,
			mail,
			kg,
			'branch_admin',
			'counter-admin@example.test'
		);
	} finally {
		await login.dispose();
	}
});
test.afterAll(async () => mail?.close());

async function familyToReview(page: Page) {
	await page.getByRole('searchbox', { name: 'Search the register' }).fill('Counterfamily');
	await page.getByRole('checkbox', { name: 'Irene Counterfamily' }).check();
	await page.getByRole('checkbox', { name: 'Jo Counterfamily' }).check();
	await page.getByRole('button', { name: 'Next', exact: true }).click();
	await page.getByRole('button', { name: 'Next', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Review' })).toBeVisible();
}

test('an usher books a visiting family in cash and sees their takings', async ({
	page,
	context
}) => {
	await context.addCookies(usher);
	await page.goto('/door');
	const event = page
		.getByRole('region', { name: 'Counter bookings' })
		.getByRole('listitem')
		.filter({ hasText: 'Counter retreat' });
	await event.getByRole('link', { name: 'Counter', exact: true }).click();
	await familyToReview(page);
	await expect(page.getByLabel('Amount', { exact: true })).toHaveValue('1.900.000');
	await page.getByRole('combobox', { name: 'Payment method' }).click();
	await expect(page.getByRole('option', { name: 'Transfer' })).toHaveCount(0);
	await page.getByRole('option', { name: 'Cash' }).click();
	expect(await auditPage(page)).toEqual([]);
	await page.getByRole('button', { name: 'Book at counter', exact: true }).click();
	await expect(page.getByRole('status')).toHaveText('Confirmed');
	await expect(page.getByText(/^[A-Z0-9]{8}$/)).toBeVisible();
	await page.getByRole('link', { name: 'My takings today' }).click();
	await expect(page.getByText(/Rp\s*1\.900\.000/)).toBeVisible();
	await expect(page.getByText('1 booking')).toBeVisible();
});

test('an unmatched cash amount stays inline and creates no booking', async ({ page, context }) => {
	await context.addCookies(usher);
	await page.goto('/door/counter/' + eventId);
	await familyToReview(page);
	const amount = page.getByLabel('Amount', { exact: true });
	let submissions = 0;
	page.on('request', (req) => {
		if (req.method() === 'POST' && req.url().endsWith('/counter-bookings')) submissions++;
	});
	await amount.fill('1.800.000');
	await page.getByRole('button', { name: 'Book at counter', exact: true }).click();
	await expect(amount).toHaveAccessibleDescription('Must equal the total');
	expect(submissions).toBe(0);
});

test('an usher gets the full event error and a branch admin gets Transfer', async ({
	page,
	context
}) => {
	await context.addCookies(usher);
	await page.goto('/door/counter/' + fullId);
	await familyToReview(page);
	await page.getByRole('button', { name: 'Book at counter', exact: true }).click();
	await expect(page.getByText('This event is full')).toBeVisible();
	await context.addCookies(admin);
	await page.goto('/door/counter/' + eventId);
	await familyToReview(page);
	await page.getByRole('combobox', { name: 'Payment method' }).click();
	await expect(page.getByRole('option', { name: 'Transfer' })).toBeVisible();
});

test('an usher reviews a revised price before submitting again', async ({
	page,
	context,
	playwright,
	baseURL
}) => {
	await context.addCookies(usher);
	const now = Date.now();
	await page.clock.setFixedTime(new Date(now - 60 * 60_000));
	await page.goto('/door/counter/' + eventId);
	await familyToReview(page);
	const amount = page.getByLabel('Amount', { exact: true });
	await expect(amount).toHaveValue('1.900.000');
	const staff = await playwright.request.newContext({
		baseURL,
		storageState: { cookies: admin, origins: [] }
	});
	try {
		const ticket = await eventTicket(staff, eventId);
		await apiJson(
			await staff.patch('/api/event-parts/ticket-types/' + ticket, {
				data: {
					price: 1000000,
					earlyPrice: 950000,
					earlyUntil: new Date(now - 30 * 60_000).toISOString()
				}
			})
		);
		const before = await apiJson(await staff.get('/api/events/' + eventId + '/bookings'));
		await page.getByRole('button', { name: 'Book at counter', exact: true }).click();
		await expect(
			page.getByText('The booking total changed. Review the new amount before paying.')
		).toBeVisible();
		await expect(amount).toHaveValue('2.000.000');
		await expect(page.getByText('Irene Counterfamily', { exact: true })).toBeVisible();
		await expect(page.getByText('Jo Counterfamily', { exact: true })).toBeVisible();
		const beforeRetry = await apiJson(await staff.get('/api/events/' + eventId + '/bookings'));
		expect(beforeRetry.counts.all).toBe(before.counts.all);
		await page.getByRole('button', { name: 'Book at counter', exact: true }).click();
		await expect(page.getByRole('status')).toHaveText('Confirmed');
		await expect(page.getByText(/^[A-Z0-9]{8}$/)).toBeVisible();
		const afterRetry = await apiJson(await staff.get('/api/events/' + eventId + '/bookings'));
		expect(afterRetry.counts.all).toBe(beforeRetry.counts.all + 1);
	} finally {
		await staff.dispose();
	}
});
