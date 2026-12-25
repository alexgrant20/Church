import { expect, test, type Page } from '../support/test';
import { fileURLToPath } from 'node:url';
import { fillDate } from '../support/date-field';
import { signIn, startAuthApi } from '../support/auth-mail';
import { eventDate, seedEvent, setFakePaymentAccount } from '../support/events';
import { branchId } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let cookies: Awaited<ReturnType<typeof signIn>>;
let branch: string;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	cookies = await signIn(request, mail);
	branch = await branchId(request);
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ context, page }) => {
	await context.addCookies(cookies);
	await page.addInitScript((id) => {
		localStorage.setItem('grii-branch', id);
		localStorage.setItem('grii-branch-name', 'GRII Jakarta');
	}, branch);
});

const localDate = (days: number) => eventDate(days).slice(0, 16);

async function addPart(
	page: Page,
	button: string,
	fields: Record<string, string>,
	checked?: string
) {
	await page.getByRole('button', { name: button, exact: true }).click();
	const sheet = page.getByRole('dialog');
	for (const [label, value] of Object.entries(fields))
		if (/^\d{4}-\d\d-\d\dT/.test(value)) await fillDate(sheet, label, value);
		else await sheet.getByLabel(label, { exact: true }).fill(value);
	if (checked) await sheet.getByRole('checkbox', { name: checked, exact: true }).check();
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(sheet).toBeHidden();
}

test('an admin creates and publishes a retreat with a three-day session and a cover', async ({
	page
}) => {
	await page.goto('/event-setup/new');
	await page.getByLabel('Event title').fill('Retret 2027');
	await page.getByLabel('Location', { exact: true }).fill('Retreat centre');
	await fillDate(page, 'Booking opens', localDate(-1));
	await fillDate(page, 'Booking closes', localDate(1));
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Retret 2027' })).toBeVisible();
	await addPart(page, 'Add session', {
		Name: 'Retreat weekend',
		Starts: localDate(4),
		Ends: localDate(7)
	});
	await addPart(page, 'Add ticket type', {
		Name: 'Room for 4',
		Price: '2400000',
		'Early price': '1900000',
		'Early price until': localDate(1)
	});
	await addPart(page, 'Add ticket type', { Name: 'Room for 2', Price: '1200000', Quota: '20' });
	await addPart(page, 'Add ticket type', { Name: 'Child under 2', Price: '0', 'Maximum age': '1' });
	await addPart(page, 'Add add-on', { Name: 'Church bus', Price: '25000' });
	await addPart(page, 'Add question', { Question: 'Allergies' }, 'Per person');
	await page.getByRole('button', { name: 'Change cover' }).click();
	const cover = page.getByRole('dialog');
	const [chooser] = await Promise.all([
		page.waitForEvent('filechooser'),
		cover.getByRole('button', { name: 'Choose photo' }).click()
	]);
	await chooser.setFiles(fileURLToPath(new URL('../fixtures/sideways-photo.jpg', import.meta.url)));
	await cover.getByRole('button', { name: 'Use photo' }).click();
	await expect(cover).toBeHidden();
	await expect(page.locator('img[src*="/cover?"]')).toHaveAttribute('src', /\?size=thumb&v=1$/);
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await page.goto('/event-setup');
	const row = page.getByRole('listitem').filter({ hasText: 'Retret 2027' });
	await expect(row).toContainText('Published');
	await expect(row).toContainText('0');
});

test('publish puts the session-end validation error under the booking close field', async ({
	page
}) => {
	const request = page.request;
	const event = await seedEvent(request, branch, { title: 'Closing rule' });
	expect((await request.post('/api/events/' + event.id + '/unpublish')).ok()).toBe(true);
	expect(
		(
			await request.patch('/api/events/' + event.id, { data: { bookingClosesAt: eventDate(9) } })
		).ok()
	).toBe(true);
	await page.goto('/event-setup/' + event.id);
	await page.getByRole('button', { name: 'Publish', exact: true }).click();
	await expect(page.getByRole('group', { name: 'Booking closes' })).toHaveAttribute(
		'aria-invalid',
		'true'
	);
	await expect(page.getByRole('group', { name: 'Booking closes' })).toHaveAccessibleDescription(
		/last session/i
	);
});

test('changing a ticket price warns the admin and leaves the booked price intact', async ({
	page,
	playwright
}) => {
	const request = page.request;
	await setFakePaymentAccount(request);
	const event = await seedEvent(request, branch, { title: 'Price history', price: 100000 });
	const detail = await (await request.get('/api/events/' + event.id)).json();
	const ticket = detail.ticketTypes[0];
	const guest = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:4173' });
	const response = await guest.post('/api/events/' + event.id + '/bookings', {
		data: {
			sessionId: event.sessionId,
			guest: {
				name: 'Booked Guest',
				email: 'booked@example.test',
				phone: '+628123456789',
				consent: true
			},
			people: [{ name: 'Booked Guest', ticketTypeId: ticket.id, addOns: [], answers: [] }],
			answers: []
		}
	});
	expect(response.ok(), await response.text()).toBe(true);
	const booking = await response.json();
	await guest.dispose();
	await page.goto('/event-setup/' + event.id);
	await page.getByRole('button', { name: 'Edit Admission' }).click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByText('Changes apply to new bookings only')).toBeVisible();
	await sheet.getByLabel('Price', { exact: true }).fill('120000');
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(sheet).toBeHidden();
	const updated = await (await request.get('/api/events/' + event.id)).json();
	expect(updated.ticketTypes[0].price).toBe(120000);
	const booked = await request.get('/api/bookings/' + booking.bookingId);
	expect(booked.ok(), await booked.text()).toBe(true);
	const saved = await booked.json();
	expect(saved.total).toBe(100000);
});
