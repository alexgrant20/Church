import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { beginMemberBooking, runHolds, seedEvent, setFakePaymentAccount } from '../support/events';
import { familyEmail, seedPhase3 } from '../support/phase-3';
import { auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let admin: Awaited<ReturnType<typeof signIn>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
const ids: Record<string, string> = {};
test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	admin = await signIn(request, mail);
	const { kg } = await seedPhase3(request, mail);
	await setFakePaymentAccount(request);
	for (const title of [
		'Paid seminar',
		'Back from checkout',
		'Clock drift',
		'Still processing',
		'Full retreat'
	]) {
		ids[title] = (
			await seedEvent(request, kg, {
				title,
				price: 125000,
				tickets:
					title === 'Clock drift'
						? [{ name: 'Adult admission', price: 125000, minAge: 18 }]
						: undefined,
				capacity: title === 'Full retreat' ? 1 : undefined
			})
		).id;
	}
	cookies = await signIn(request, mail, familyEmail);
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ context }) => {
	await context.addCookies(cookies);
});

const checkout = /\/api\/test\/fake-snap\//;
const reviewPay = /Pay Rp\s*125\.000/;

test('payment settles through the fake Snap page and gives the attendee a QR ticket', async ({
	page,
	request
}) => {
	await beginMemberBooking(page, ids['Paid seminar']);
	await page.getByRole('button', { name: reviewPay }).click();
	await expect(page).toHaveURL(checkout);
	await page.getByRole('button', { name: 'Pay', exact: true }).click();
	await expect(page).toHaveURL(/\/bookings\/.+\?return=1/);
	await expect(page.getByText('Paid', { exact: true })).toBeVisible();
	await expect(page.getByRole('img', { name: 'Ticket QR code' })).toBeVisible();
	await expect(page.getByText('Ticket code', { exact: true })).toBeVisible();
	await expect(page.getByText(/^[A-Z0-9]{8}$/)).toBeVisible();
	await expect(page.getByText('Andreas Wijaya', { exact: true })).toBeVisible();
	const charge = await request.post(
		'/api/bookings/' + new URL(page.url()).pathname.split('/').at(-1) + '/adjust',
		{
			headers: { Cookie: admin.map(({ name, value }) => name + '=' + value).join('; ') },
			data: { amount: 25000, reason: 'Room upgrade' }
		}
	);
	expect(charge.ok()).toBe(true);
	await page.reload();
	await expect(page.getByText(/^Amount due: Rp\s*25\.000$/)).toBeVisible();
	await expect(page.getByText(/^Paid: Rp\s*125\.000$/)).toBeVisible();
	await expect(page.getByText('Paid', { exact: true })).toHaveCount(0);
	await page.setViewportSize({ width: 360, height: 760 });
	await page.addStyleTag({ content: 'html { font-size: 200%; }' });
	expect(await auditPage(page)).toEqual([]);
});

test('Back from Midtrans shows the hold and Pay reuses the same Snap link', async ({ page }) => {
	await beginMemberBooking(page, ids['Back from checkout']);
	await page.getByRole('button', { name: reviewPay }).click();
	await expect(page).toHaveURL(checkout);
	const snapUrl = page.url();
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(page.getByText('Waiting for payment', { exact: true })).toBeVisible();
	await expect(page.getByRole('timer')).toBeVisible();
	await page.getByRole('button', { name: 'Pay', exact: true }).click();
	await expect(page).toHaveURL(snapUrl);
	await page.goBack();
	await expect(page.getByText('Waiting for payment', { exact: true })).toBeVisible();
});

test('a clock five minutes slow refreshes at zero; release and Book again come from the API', async ({
	page,
	request
}) => {
	await page.clock.install({ time: new Date(Date.now() - 300_000) });
	await beginMemberBooking(page, ids['Clock drift']);
	await page.getByRole('button', { name: reviewPay }).click();
	await expect(page).toHaveURL(checkout);
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	const detail = new URL(page.url()).pathname;
	const booking = await (await page.request.get('/api' + detail)).json();
	const remaining = Date.parse(booking.holdUntil) - Date.parse(booking.serverNow);
	await expect(page.getByRole('timer')).toBeVisible();
	expect(await page.getByRole('timer').textContent()).toMatch(/(?:09|10):\d\d/);
	await page.goto(detail);
	await expect(page.getByRole('timer')).toBeVisible();
	const pending = page.waitForResponse('**/api' + detail);
	await page.clock.fastForward(remaining + 2000);
	expect((await (await pending).json()).status).toBe('pending');
	await expect(page.getByText('Your places were released', { exact: true })).toHaveCount(0);
	await runHolds(request, new Date(Date.parse(booking.holdUntil) + 1).toISOString());
	await page.clock.fastForward(remaining + 2000);
	await expect(page.getByText('Your places were released', { exact: true })).toBeVisible();
	await page.getByRole('link', { name: 'Book again' }).click();
	await expect(page.getByRole('checkbox', { name: 'Andreas Wijaya' })).toBeChecked();
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByRole('combobox', { name: /Ticket for Andreas Wijaya/ })).toContainText(
		'Adult admission'
	);
});

test('returning without settling stops after two minutes and explains what happens next', async ({
	page
}) => {
	await page.clock.install();
	await beginMemberBooking(page, ids['Still processing']);
	await page.getByRole('button', { name: reviewPay }).click();
	await expect(page).toHaveURL(checkout);
	await page.getByRole('button', { name: 'Back', exact: true }).click();
	await expect(page.getByText('Waiting for payment', { exact: true })).toBeVisible();
	await page.clock.fastForward(120_001);
	await expect(
		page.getByText(
			'Payment not confirmed yet. If you paid, it will show here soon; we also email you.'
		)
	).toBeVisible();
});

test('member joins the waitlist of a full event, cancels, and sees it in My bookings', async ({
	page
}) => {
	await beginMemberBooking(page, ids['Full retreat'], ['Andreas Wijaya', 'Cindy Wijaya']);
	await page.getByRole('button', { name: 'Join the waitlist' }).click();
	await page.getByRole('button', { name: 'Cancel booking', exact: true }).click();
	const dialog = page.getByRole('alertdialog');
	await expect(dialog).toContainText('Full retreat');
	await expect(dialog).toContainText('Cindy Wijaya');
	await dialog.getByRole('button', { name: 'Cancel booking', exact: true }).click();
	await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
	await page.goto('/bookings');
	const upcoming = page.getByRole('region', { name: 'Upcoming bookings' });
	await expect(upcoming.getByRole('link', { name: /Full retreat/ })).toBeVisible();
	await page.setViewportSize({ width: 360, height: 760 });
	await page.addStyleTag({ content: 'html { font-size: 200%; }' });
	expect(await auditPage(page)).toEqual([]);
});
