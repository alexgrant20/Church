import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { beginMemberBooking, runHolds, seedEvent, setFakePaymentAccount } from '../support/events';
import { familyEmail, seedPhase3 } from '../support/phase-3';
import { auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let memberEvent: Awaited<ReturnType<typeof seedEvent>>;
let guestEvent: Awaited<ReturnType<typeof seedEvent>>;
let cookies: Awaited<ReturnType<typeof signIn>>;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const { kg } = await seedPhase3(request, mail);
	await setFakePaymentAccount(request);
	memberEvent = await seedEvent(request, kg, {
		title: 'Limited seminar',
		capacity: 1,
		price: 850000
	});
	guestEvent = await seedEvent(request, kg, {
		title: 'Limited concert',
		capacity: 1,
		price: 850000
	});
	cookies = await signIn(request, mail, familyEmail);
});
test.afterAll(async () => mail?.close());

async function fillOne(page: import('@playwright/test').Page, eventId: string) {
	const detail = await (await page.request.get('/api/public/events/' + eventId)).json();
	const response = await page.request.post('/api/events/' + eventId + '/bookings', {
		data: {
			sessionId: detail.sessions[0].id,
			people: [
				{ name: 'First Guest', ticketTypeId: detail.ticketTypes[0].id, addOns: [], answers: [] }
			],
			answers: [],
			guest: {
				name: 'First Guest',
				email: 'first-' + eventId + '@example.test',
				phone: '081234567890',
				consent: true
			}
		}
	});
	expect(response.ok(), await response.text()).toBe(true);
	return response.json() as Promise<{ status: string; holdUntil: string }>;
}

test('an open waitlist refreshes to an offer with Pay within 30 seconds', async ({
	page,
	request,
	context
}) => {
	const first = await fillOne(page, memberEvent.id);
	expect(first.status).toBe('pending');
	await context.addCookies(cookies);
	await page.clock.install();
	await beginMemberBooking(page, memberEvent.id);
	await page.getByRole('button', { name: 'Join the waitlist' }).click();
	await expect(
		page.getByText('You are number 1 in line · 0 places needed ahead of you')
	).toBeVisible();
	await expect(page.getByText(/Possibly by .* if unpaid places are released/)).toBeVisible();
	await runHolds(request, new Date(Date.parse(first.holdUntil) + 1).toISOString());
	await page.clock.fastForward(30_000);
	await expect(page.getByText('A place is free: pay within 10 minutes')).toBeVisible();
	await page.getByRole('button', { name: 'Pay', exact: true }).click();
	await expect(page).toHaveURL(/\/api\/test\/fake-snap\//);
});

test('a guest can read their waitlist position from the token link', async ({ page }) => {
	expect((await fillOne(page, guestEvent.id)).status).toBe('pending');
	const detail = await (await page.request.get('/api/public/events/' + guestEvent.id)).json();
	const email = 'waitlist-guest@example.test';
	const response = await page.request.post('/api/events/' + guestEvent.id + '/bookings', {
		data: {
			sessionId: guestEvent.sessionId,
			people: [
				{ name: 'Waiting Guest', ticketTypeId: detail.ticketTypes[0].id, addOns: [], answers: [] }
			],
			answers: [],
			guest: { name: 'Waiting Guest', email, phone: '081234567890', consent: true }
		}
	});
	expect(response.ok(), await response.text()).toBe(true);
	expect((await response.json()).status).toBe('waitlisted');
	const mailItem = await mail.waitForMail({
		to: email,
		match: /You are on the waitlist|Anda masuk daftar tunggu/
	});
	await page.goto(mailItem.link!);
	await expect(
		page.getByText('You are number 1 in line · 0 places needed ahead of you')
	).toBeVisible();
	await page.setViewportSize({ width: 360, height: 760 });
	await page.addStyleTag({ content: 'html { font-size: 200%; }' });
	expect(await auditPage(page)).toEqual([]);
});
