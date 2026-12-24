import { expect, test, type Page } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { runHolds, seedEvent, setFakePaymentAccount } from '../support/events';
import { auditPage } from '../support/style-audit';
import { branchId } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let free: string;
let paid: string;
test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const branch = await branchId(request);
	await setFakePaymentAccount(request);
	free = (await seedEvent(request, branch, { title: 'Guest concert' })).id;
	paid = (await seedEvent(request, branch, { title: 'Guest seminar', price: 850000 })).id;
});
test.afterAll(async () => mail?.close());

async function guestReview(page: Page, id: string, email: string, guests = 1) {
	await page.goto('/events/' + id + '/book');
	await page.getByLabel('Your name').fill('Guest Booker');
	await page.getByLabel('Email', { exact: true }).fill(email);
	await page.getByLabel('Phone', { exact: true }).fill('081234567890');
	await page.getByRole('checkbox', { name: /I agree/ }).check();
	for (let index = 1; index <= guests; index++) {
		await page.getByRole('button', { name: 'Add someone' }).click();
		await page.getByLabel('Name of person ' + index).fill('Guest Attendee ' + index);
	}
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
}

async function makeFreeBooking(page: Page, email: string, guests = 1) {
	await guestReview(page, free, email, guests);
	await page.getByRole('button', { name: 'Book', exact: true }).click();
	await expect(page.getByText('Check your email: confirm within 10 minutes')).toBeVisible();
	const { link } = await mail.waitForMail({
		to: email,
		match: /Complete your booking|Selesaikan pendaftaran acara Anda/
	});
	return new URL(link!);
}

test('a guest confirms two free tickets by button and the same clean link opens the ticket again', async ({
	page
}) => {
	const link = await makeFreeBooking(page, 'concert-guest@example.test', 2);
	expect(link.hash).toMatch(/^#t=[A-Za-z0-9_-]{43}$/);
	await page.goto(link.href);
	const confirm = page.getByRole('button', { name: 'Confirm my booking' });
	await expect(confirm).toBeVisible();
	expect(new URL(page.url()).hash).toBe('');
	await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
	await expect(page.getByText('Ticket code', { exact: true })).toHaveCount(0);
	const response = await page.request.get('/api/public' + link.pathname, {
		headers: { 'X-Booking-Token': link.hash.slice(3) }
	});
	expect((await response.json()).status).toBe('pending');
	await confirm.click();
	await expect(page.getByText('Ticket code', { exact: true })).toBeVisible();
	await expect(page.getByText('Guest Attendee 1', { exact: true })).toBeVisible();
	await expect(page.getByText('Guest Attendee 2', { exact: true })).toBeVisible();
	await page.goto(link.href);
	await expect(page.getByRole('img', { name: 'Ticket QR code' })).toBeVisible();
	await expect.poll(() => new URL(page.url()).hash).toBe('');
	await expect(confirm).toHaveCount(0);
});

test('a paid guest returns with the token from this tab but a fresh context needs the link', async ({
	page,
	browser
}) => {
	await guestReview(page, paid, 'paid-guest@example.test');
	await page.getByRole('button', { name: /Pay Rp\s*850\.000/ }).click();
	await expect(page).toHaveURL(/\/api\/test\/fake-snap\//);
	expect(await page.evaluate(() => document.referrer)).toBe('');
	await page.getByRole('button', { name: 'Pay', exact: true }).click();
	await expect(page).toHaveURL(/\/bookings\/.+\?return=1/);
	await expect(page.getByText('Paid', { exact: true })).toBeVisible();
	await expect(page.getByRole('img', { name: 'Ticket QR code' })).toBeVisible();
	const guest = await browser.newContext();
	try {
		const fresh = await guest.newPage();
		await fresh.goto(page.url());
		await expect(fresh.getByText('Open the link in your email')).toBeVisible();
	} finally {
		await guest.close();
	}
});

test('an expired free link shows the event and cannot confirm', async ({ page, request }) => {
	const link = await makeFreeBooking(page, 'expired-guest@example.test');
	const response = await page.request.get('/api/public' + link.pathname, {
		headers: { 'X-Booking-Token': link.hash.slice(3) }
	});
	const booking = await response.json();
	await runHolds(request, new Date(Date.parse(booking.holdUntil) + 1).toISOString());
	await page.goto(link.href);
	await expect(page.getByText('This booking expired', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Confirm my booking' })).toHaveCount(0);
	await expect(page.getByRole('link', { name: 'View event', exact: true })).toHaveAttribute(
		'href',
		'/events/' + free
	);
	await page.setViewportSize({ width: 360, height: 760 });
	await page.addStyleTag({ content: 'html { font-size: 200%; }' });
	expect(await auditPage(page)).toEqual([]);
});
