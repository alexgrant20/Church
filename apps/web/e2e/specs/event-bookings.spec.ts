import { expect, test, type Page } from '../support/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedEvent, setFakePaymentAccount } from '../support/events';
import { apiJson, eventTicket, guestBookingBody, staffCookies } from '../support/staff-events';
import { branchId } from '../support/worship';

// Each case continues from the bookings the one before left, so a retry has to run them all again.
test.describe.configure({ mode: 'serial' });

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let admin: Awaited<ReturnType<typeof signIn>>;
let pastor: Awaited<ReturnType<typeof signIn>>;
let event: Awaited<ReturnType<typeof seedEvent>>;
let paidCode: string;
let pendingCode: string;

test.beforeAll(async ({ request, playwright, baseURL }) => {
	mail = await startAuthApi();
	admin = await signIn(request, mail);
	const branch = await branchId(request);
	await setFakePaymentAccount(request);
	event = await seedEvent(request, branch, { title: 'Bookings workshop', price: 500000 });
	const ticketId = await eventTicket(request, event.id);
	const paid = await apiJson(
		await request.post('/api/events/' + event.id + '/counter-bookings', {
			data: {
				...guestBookingBody(event.sessionId, ticketId, 'Paid Booker'),
				payment: { method: 'cash', amount: 500000 }
			}
		})
	);
	paidCode = paid.ticketCode;
	const guest = await playwright.request.newContext({ baseURL });
	try {
		const pending = await apiJson(
			await guest.post('/api/events/' + event.id + '/bookings', {
				data: {
					...guestBookingBody(event.sessionId, ticketId, 'Pending Booker'),
					guest: {
						name: 'Pending Booker',
						email: 'pending-booker@example.test',
						phone: '081234567890',
						consent: true
					}
				}
			})
		);
		pendingCode = pending.ticketCode;
		pastor = await staffCookies(
			request,
			guest,
			mail,
			branch,
			'pastor',
			'bookings-pastor@example.test'
		);
	} finally {
		await guest.dispose();
	}
});
test.afterAll(async () => mail?.close());

async function openBooking(page: Page, code: string) {
	await page.getByRole('button', { name: code }).click();
	const detail = page.getByRole('dialog');
	await expect(detail).toBeVisible();
	return detail;
}

test('staff adjust a booking with a reason and record a partial cash payment', async ({
	page,
	context
}) => {
	await context.addCookies(admin);
	await page.goto('/event-setup/' + event.id + '/bookings');
	await page.getByRole('searchbox', { name: 'Search bookings' }).fill('Pending Booker');
	await expect(page.getByRole('button', { name: paidCode })).toHaveCount(0);
	const detail = await openBooking(page, pendingCode);
	await expect(detail.getByText('Admission', { exact: true })).toBeVisible();
	await detail.getByRole('button', { name: 'Adjust', exact: true }).click();
	const adjust = page.getByRole('alertdialog');
	await adjust.getByLabel('Amount', { exact: true }).fill('-100.000');
	await expect(adjust.getByRole('button', { name: 'Apply adjustment' })).toBeDisabled();
	await adjust.getByLabel('Reason').fill('Retreat subsidy');
	await adjust.getByRole('button', { name: 'Apply adjustment' }).click();
	await expect(detail.getByText(/Amount due: Rp\s*400\.000/)).toBeVisible();
	await expect(detail.getByText('Retreat subsidy')).toBeVisible();
	await detail.getByRole('button', { name: 'Record payment' }).click();
	const payment = page.getByRole('dialog', { name: 'Record payment' });
	await payment.getByLabel('Amount', { exact: true }).fill('150.000');
	await payment.getByRole('button', { name: 'Record payment' }).click();
	await expect(detail.getByText(/Amount due: Rp\s*250\.000/)).toBeVisible();
	await expect(detail.getByText(/Paid: Rp\s*150\.000/)).toBeVisible();
	await expect(detail.getByText(/Total: Rp\s*400\.000/)).toBeVisible();
	await page.keyboard.press('Escape');
	const row = page.getByRole('row').filter({ hasText: pendingCode });
	await expect(row.getByRole('cell').filter({ hasText: /Rp\s*400\.000/ })).toBeVisible();
});

test('staff charge extra on a confirmed booking and record the payment', async ({
	page,
	context
}) => {
	await context.addCookies(admin);
	await page.goto('/event-setup/' + event.id + '/bookings');
	const detail = await openBooking(page, paidCode);
	await expect(detail.getByText(/Amount due: Rp\s*0/)).toBeVisible();
	await expect(detail.getByRole('button', { name: 'Record payment' })).toHaveCount(0);
	await detail.getByRole('button', { name: 'Adjust', exact: true }).click();
	const adjust = page.getByRole('alertdialog');
	await adjust.getByLabel('Amount', { exact: true }).fill('50.000');
	await adjust.getByLabel('Reason').fill('Room upgrade');
	await adjust.getByRole('button', { name: 'Apply adjustment' }).click();
	await expect(detail.getByText(/Amount due: Rp\s*50\.000/)).toBeVisible();
	await detail.getByRole('button', { name: 'Record payment' }).click();
	const payment = page.getByRole('dialog', { name: 'Record payment' });
	await expect(payment.getByLabel('Amount', { exact: true })).toHaveValue('50.000');
	await payment.getByRole('button', { name: 'Record payment' }).click();
	await expect(detail.getByText(/Paid: Rp\s*550\.000/)).toBeVisible();
	await expect(detail.getByText(/Amount due: Rp\s*0/)).toBeVisible();
	await expect(detail.getByText('Refund due', { exact: true })).toHaveCount(0);
});

test('a paid cancellation appears in Refund due and marking refunded clears the count', async ({
	page,
	context
}) => {
	await context.addCookies(admin);
	await page.goto('/event-setup/' + event.id + '/bookings');
	const detail = await openBooking(page, paidCode);
	await detail.getByRole('button', { name: 'Cancel booking' }).click();
	const cancel = page.getByRole('alertdialog');
	await expect(cancel.getByRole('button', { name: 'Cancel booking' })).toBeDisabled();
	await cancel.getByLabel('Reason').fill('Requested cancellation');
	await cancel.getByRole('button', { name: 'Cancel booking' }).click();
	await expect(detail.getByText('Cancelled', { exact: true })).toBeVisible();
	await page.keyboard.press('Escape');
	await page.getByRole('button', { name: 'Refund due 1' }).click();
	await expect(page.getByRole('button', { name: pendingCode })).toHaveCount(0);
	await openBooking(page, paidCode);
	await detail.getByRole('button', { name: 'Mark refunded' }).click();
	const refund = page.getByRole('alertdialog');
	const refundAmount = refund.getByLabel('Amount', { exact: true });
	await expect(refundAmount).toHaveValue('550.000');
	await refundAmount.fill('600.000');
	await refund.getByLabel('Reason').fill('Refund sent by bank');
	await refund.getByRole('button', { name: 'Mark refunded' }).click();
	await expect(refund.getByText('Enter an amount within the refund due.')).toBeVisible();
	await refundAmount.fill('500.000');
	await refund.getByRole('button', { name: 'Mark refunded' }).click();
	await expect(detail.getByRole('button', { name: 'Mark refunded' })).toHaveCount(0);
	await expect(detail.getByText(/Paid: Rp\s*50\.000/)).toBeVisible();
	await expect(detail.getByText('Refund', { exact: true })).toBeVisible();
	await expect(detail.getByText(/^-\s*Rp\s*500\.000$/)).toBeVisible();
	await expect(detail.getByText(/Amount due/)).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(page.getByRole('button', { name: 'Refund due 0' })).toBeVisible();
	await expect(page.getByRole('button', { name: paidCode })).toHaveCount(0);
});

test('a pastor can read a booking and has no management actions', async ({ page, context }) => {
	await context.addCookies(pastor);
	await page.goto('/my-services');
	await page.getByRole('navigation').getByRole('link', { name: 'Events', exact: true }).click();
	await expect(page.getByRole('link', { name: 'New event' })).toHaveCount(0);
	await page.getByRole('link', { name: 'Bookings workshop' }).click();
	await expect(page).toHaveURL('/event-setup/' + event.id + '/bookings');
	await expect(page.getByRole('heading', { name: 'Bookings' })).toBeVisible();
	const detail = await openBooking(page, pendingCode);
	await expect(detail.getByText('Admission', { exact: true })).toBeVisible();
	for (const name of ['Adjust', 'Record payment', 'Cancel booking', 'Mark refunded', 'Edit']) {
		await expect(detail.getByRole('button', { name, exact: true })).toHaveCount(0);
	}
});
