import { expect, test, type APIRequestContext } from '@playwright/test';
import { email } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { familyEmail, seedPhase3 } from '../support/phase-3';
import { branchId } from '../support/worship';

let mail: Awaited<ReturnType<typeof startAuthApi>>;

test.beforeAll(async () => {
	mail = await startAuthApi();
});

test('phase 3 fixtures provide a member household and open services', async ({
	request,
	playwright
}) => {
	await signIn(request, mail);
	const fixtures = await seedPhase3(request, mail);
	const member = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:4173' });
	try {
		await signIn(member, mail, familyEmail);
		const response = await member.get('/api/me/check-in');
		expect(response.ok(), await response.text()).toBe(true);
		expect(fixtures.family).toHaveLength(3);
		expect(fixtures.largeFamily).toHaveLength(9);
		const services = await member.get('/api/check-in/PI/services');
		expect(await services.text()).toContain(fixtures.piService);
	} finally {
		await member.dispose();
	}
});
test.afterAll(async () => mail?.close());

async function post(request: APIRequestContext, path: string, data?: object) {
	const response = await request.post('/api' + path, { data });
	expect(response.ok(), await response.text()).toBe(true);
	return response.json();
}

async function seedEvent(request: APIRequestContext) {
	const now = Date.now();
	const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
	const { id } = await post(request, '/events', {
		branchId: await branchId(request),
		title: 'Mail fixture retreat',
		location: 'Main hall',
		bookingOpensAt: at(-1),
		bookingClosesAt: at(1)
	});
	const path = '/events/' + id;
	const { id: sessionId } = await post(request, path + '/sessions', {
		name: 'Morning',
		startsAt: at(2),
		endsAt: at(3)
	});
	const { id: free } = await post(request, path + '/ticket-types', { name: 'Free', price: 0 });
	const { id: paid } = await post(request, path + '/ticket-types', { name: 'Paid', price: 5000 });
	const account = await request.put('/api/payment-accounts', {
		data: {
			branchId: null,
			clientKey: 'fake-client',
			serverKey: 'fake-server',
			isProduction: false
		}
	});
	expect(account.ok(), await account.text()).toBe(true);
	await post(request, path + '/publish');
	return { path, sessionId, free, paid };
}

test('booking mail survives a second login and fake payments settle through notify', async ({
	request,
	playwright,
	page
}) => {
	await signIn(request, mail);
	const { path, sessionId, free, paid } = await seedEvent(request);
	const guest = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:4173' });
	try {
		const book = (ticketTypeId: string) =>
			post(guest, path + '/bookings', {
				sessionId,
				people: [{ name: 'Guest', ticketTypeId, addOns: [], answers: [] }],
				answers: [],
				guest: { name: 'Guest', phone: '081234567890', email, consent: true }
			});
		const { bookingId: freeId } = await book(free);
		await signIn(request, mail);
		const notice = await mail.waitForMail({ to: email, match: new RegExp(freeId) });
		expect(notice.link).toContain('/bookings/' + freeId + '#t=');
		const { bookingId: paidId } = await book(paid);
		const paidNotice = await mail.waitForMail({ to: email, match: new RegExp(paidId) });
		const token = new URLSearchParams(new URL(paidNotice.link!).hash.slice(1)).get('t')!;
		const booking = '/api/public/bookings/' + paidId;
		const headers = { 'X-Booking-Token': token };
		const checkout = await guest.post(booking + '/pay', { headers });
		expect(checkout.ok(), await checkout.text()).toBe(true);
		const { redirectUrl } = await checkout.json();
		expect(redirectUrl).toMatch(/^\/api\/test\/fake-snap\//);
		await page.goto(redirectUrl);
		await expect(page.getByRole('button', { name: 'Pay' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Back' })).toBeVisible();
		await post(guest, '/test/payments/' + redirectUrl.split('/').at(-1) + '/settle');
		expect(await (await guest.get(booking, { headers })).json()).toMatchObject({
			status: 'confirmed'
		});
		expect(
			await post(guest, '/test/jobs/holds', {
				now: new Date(Date.now() + 11 * 60_000).toISOString()
			})
		).toMatchObject({ expired: 1 });
	} finally {
		await guest.dispose();
	}
});
