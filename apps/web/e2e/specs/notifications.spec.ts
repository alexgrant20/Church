import { expect, test, type APIRequestContext, type Page, type Request } from '../support/test';
import { password } from '../support/auth-account';
import { readCode, signIn, startAuthApi } from '../support/auth-mail';
import { seedEvent } from '../support/events';
import { familyEmail, largeFamilyEmail, seedPhase3, usherEmail } from '../support/phase-3';
import { auditPage } from '../support/style-audit';

type Cookies = Awaited<ReturnType<typeof signIn>>;
let mail: Awaited<ReturnType<typeof startAuthApi>>;
let seeded: Awaited<ReturnType<typeof seedPhase3>>;
let staff: Cookies;
let member: Cookies;
let usher: Cookies;
let staffId: string;

test.beforeAll(async ({ playwright, request }) => {
	mail = await startAuthApi();
	staff = await signIn(request, mail);
	staffId = (await (await request.get('/api/auth/me')).json()).personId;
	seeded = await seedPhase3(request, mail);
	const other = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:4173' });
	usher = await signIn(other, mail, usherEmail);
	member = await signIn(other, mail, familyEmail);
	await other.dispose();
	await signIn(request, mail);
});
test.afterAll(async () => mail?.close());

const bell = (page: Page, name: string | RegExp) =>
	page
		.locator('header')
		.locator('a, button')
		.and(page.getByLabel(name, { exact: true }));
const unread = '**/api/me/notifications/unread';

async function tell(request: APIRequestContext, personId: string, kind: string, data: object) {
	const response = await request.post('/api/test/notify', { data: { personId, kind, data } });
	expect(response.ok(), await response.text()).toBe(true);
}
const approve = (request: APIRequestContext, personId: string, name: string) =>
	tell(request, personId, 'addition_approved', { name });

async function clear(page: Page) {
	const { items } = await (await page.request.get('/api/me/notifications')).json();
	if (items[0])
		await page.request.post('/api/me/notifications/read', { data: { seen: [items[0].id] } });
}

async function choose(page: Page, name: string) {
	await page.getByRole('button', { name: /Language|Bahasa/ }).click();
	await page.getByRole('menuitem', { name }).click();
}

test('someone nothing has happened to sees a bell without a number and an empty list', async ({
	page,
	context
}) => {
	await context.addCookies(usher);
	await page.goto('/me');
	await bell(page, 'Notifications').click();
	await expect(page).toHaveURL('/notifications');
	await expect(page.getByText('No notifications yet.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Mark all as read' })).toHaveCount(0);
});

test('a waitlisted member finds the free place behind the bell', async ({
	page,
	playwright,
	context
}) => {
	const request = await playwright.request.newContext({
		baseURL: 'http://127.0.0.1:4173',
		storageState: { cookies: staff, origins: [] }
	});
	const event = await seedEvent(request, seeded.kg, { title: 'Limited seminar', capacity: 1 });
	const detail = await (await request.get('/api/public/events/' + event.id)).json();
	const book = async (from: APIRequestContext, people: object) => {
		const response = await from.post('/api/events/' + event.id + '/bookings', {
			data: {
				sessionId: event.sessionId,
				answers: [],
				people: [{ ticketTypeId: detail.ticketTypes[0].id, addOns: [], answers: [], ...people }]
			}
		});
		expect(response.ok(), await response.text()).toBe(true);
		return response.json();
	};
	await context.addCookies(member);
	await clear(page);
	// The first booking is by staff of the same branch, who then give the place up.
	const first = await book(request, { personId: staffId });
	const waiting = await book(page.request, { personId: seeded.family[0].id });
	expect(waiting.status).toBe('waitlisted');
	await page.goto('/me');
	await expect(bell(page, 'Notifications')).toBeVisible();
	const cancelled = await request.post(`/api/bookings/${first.bookingId}/cancel`, {
		data: { reason: 'Cannot come' }
	});
	expect(cancelled.ok(), await cancelled.text()).toBe(true);
	await page.getByRole('link', { name: 'Events', exact: true }).click();
	await bell(page, 'Notifications, 1 unread').click();
	await expect(page).toHaveURL('/notifications');
	await page.getByRole('link', { name: /Booking confirmed: Limited seminar/ }).click();
	await expect(page).toHaveURL('/bookings/' + waiting.bookingId);
	await expect(bell(page, 'Notifications')).toBeVisible();
	await page.goBack();
	await expect(page.getByRole('link', { name: /Limited seminar/ })).toBeVisible();
	await expect(bell(page, 'Notifications')).toBeVisible();
	await expect(page.getByText('unread', { exact: true })).toHaveCount(0);
	await request.dispose();
});

test('a line still opens when marking it as read fails', async ({ page, request, context }) => {
	await context.addCookies(member);
	await clear(page);
	await approve(request, seeded.family[0].id, 'Offline Child');
	await page.route('**/api/me/notifications/*/read', (route) => route.abort());
	await page.goto('/notifications');
	await page.getByRole('link', { name: /Offline Child/ }).click();
	await expect(page).toHaveURL('/me');
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await expect(bell(page, 'Notifications, 1 unread')).toBeVisible();
});

test('a line without a page is unread again when marking it as read fails', async ({
	page,
	context
}) => {
	await context.addCookies(staff);
	await clear(page);
	await tell(page.request, staffId, 'preaching_removed', {
		startsAt: '2027-01-10T01:00:00Z',
		service: 'Sunday Service',
		branch: 'Test branch',
		timezone: 'Asia/Jakarta'
	});
	await page.route('**/api/me/notifications/*/read', (route) => route.abort());
	await page.goto('/people');
	await bell(page, 'Notifications, 1 unread').click();
	const line = page.getByRole('dialog').getByRole('button', { name: /no longer scheduled/ });
	const failed = page.waitForEvent('requestfailed');
	await line.click();
	await failed;
	await expect(line).toContainText('unread');
	await page.unroute('**/api/me/notifications/*/read');
	await line.click();
	await expect(line).toHaveCount(0);
	await expect(page.getByRole('dialog').getByText('unread', { exact: true })).toHaveCount(0);
});

test('mark all reads what was on screen and leaves what arrived after it', async ({
	page,
	request,
	context
}) => {
	await context.addCookies(member);
	await clear(page);
	for (const name of ['First', 'Second']) await approve(request, seeded.family[0].id, name);
	await page.goto('/notifications');
	await expect(bell(page, 'Notifications, 2 unread')).toBeVisible();
	await expect(page.getByRole('link', { name: /Second/ })).toBeVisible();
	await approve(request, seeded.family[0].id, 'Later');
	const all = page.getByRole('button', { name: 'Mark all as read' });
	await all.click();
	await expect(bell(page, 'Notifications, 1 unread')).toBeVisible();
	await expect(page.getByRole('link', { name: /Later/ })).toContainText('unread');
	await expect(page.getByRole('link', { name: /Second/ })).not.toContainText('unread');
	await all.click();
	await expect(bell(page, 'Notifications')).toBeVisible();
	await expect(all).toHaveCount(0);
});

test('an open list shows what arrives, on returning to the app and on tapping the bell', async ({
	page,
	request,
	context
}) => {
	await context.addCookies(member);
	await clear(page);
	await page.goto('/notifications');
	await expect(page.locator('main')).toContainText(/notifications/i);
	await page.waitForLoadState('networkidle');
	await approve(request, seeded.family[0].id, 'While away');
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await expect(page.getByRole('link', { name: /While away/ })).toBeVisible();
	await approve(request, seeded.family[0].id, 'Before the tap');
	await bell(page, 'Notifications, 1 unread').click();
	await expect(page.getByRole('link', { name: /Before the tap/ })).toBeVisible();
	await expect(bell(page, 'Notifications, 2 unread')).toBeVisible();
});

test('an open list shows what arrives also when the unread number stays the same', async ({
	page,
	request,
	context
}) => {
	await context.addCookies(member);
	await clear(page);
	await approve(request, seeded.family[0].id, 'Read elsewhere');
	await page.goto('/notifications');
	await expect(page.getByRole('link', { name: /Read elsewhere/ })).toBeVisible();
	await expect(bell(page, 'Notifications, 1 unread')).toBeVisible();
	await clear(page);
	await approve(request, seeded.family[0].id, 'Took its place');
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await expect(page.getByRole('link', { name: /Took its place/ })).toBeVisible();
	await expect(bell(page, 'Notifications, 1 unread')).toBeVisible();
});

test('old lines follow the language on screen', async ({ page, request, context }) => {
	await context.addCookies(member);
	await clear(page);
	await approve(request, seeded.family[0].id, 'Bilingual');
	await page.goto('/notifications');
	await expect(page.getByText('Adding a family member was approved: Bilingual')).toBeVisible();
	await choose(page, 'Indonesia');
	await expect(page.getByText('Penambahan anggota keluarga disetujui: Bilingual')).toBeVisible();
	await expect(page.getByText('Adding a family member was approved: Bilingual')).toHaveCount(0);
	await expect(bell(page, 'Notifikasi, 1 belum dibaca')).toBeVisible();
	await choose(page, 'English');
	await expect(page.getByText('Adding a family member was approved: Bilingual')).toBeVisible();
});

test('staff read the list beside their page and a line opens the service', async ({
	page,
	request,
	context
}) => {
	const id = seeded.jktService;
	await context.addCookies(staff);
	await clear(page);
	await tell(request, staffId, 'preaching_scheduled', {
		serviceId: id,
		count: 1,
		startsAt: '2027-01-03T01:00:00Z',
		service: 'Sunday Service',
		branch: 'Test branch',
		timezone: 'Asia/Jakarta'
	});
	await tell(request, staffId, 'preaching_removed', {
		startsAt: '2027-01-10T01:00:00Z',
		service: 'Sunday Service',
		branch: 'Test branch',
		timezone: 'Asia/Jakarta'
	});
	await page.goto('/people');
	await expect(bell(page, 'Notifications, 2 unread')).toHaveText('2');
	await bell(page, 'Notifications, 2 unread').click();
	const sheet = page.getByRole('dialog', { name: 'Notifications' });
	await expect(page).toHaveURL('/people');
	await expect(sheet.getByText('Sun, 3 Jan, 08:00 · Sunday Service · Test branch')).toBeVisible();
	await sheet.getByRole('button', { name: /no longer scheduled/ }).click();
	await expect(sheet.getByText('unread', { exact: true })).toHaveCount(1);
	await expect(sheet).toBeVisible();
	await sheet.getByRole('link', { name: /You are scheduled to preach/ }).click();
	await expect(page).toHaveURL('/my-services/' + id);
	await expect(page.getByLabel('Sermon title')).toBeVisible();
	await expect(sheet).toHaveCount(0);
	await expect(bell(page, 'Notifications')).toBeVisible();
});

test('a list that fails says so and can be tried again', async ({ page, request, context }) => {
	await context.addCookies(member);
	await approve(request, seeded.family[0].id, 'Second try');
	const list = /\/api\/me\/notifications(\?|$)/;
	await page.route(list, (route) => route.abort());
	await page.route(unread, (route) => route.abort());
	await page.goto('/notifications');
	await expect(page.getByText('Your notifications could not be loaded.')).toBeVisible();
	await expect(bell(page, 'Notifications')).toBeVisible();
	await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
	await page.unroute(list);
	await page.getByRole('button', { name: 'Retry' }).click();
	await expect(page.getByRole('link', { name: /Second try/ })).toBeVisible();
});

test('both headers and the list fit a small phone with large text', async ({
	page,
	request,
	context
}) => {
	const long = 'Maria Magdalena Kusumawardhani Wijayakusuma-Hadiningrat';
	await approve(request, seeded.family[0].id, long);
	await approve(request, staffId, long);
	await page.setViewportSize({ width: 360, height: 760 });
	const large = () => page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
	for (const locale of ['en', 'id']) {
		await context.addCookies(member);
		await page.request.put('/api/me/locale', { data: { locale } });
		for (const path of ['/me', '/notifications']) {
			await page.goto(path);
			await expect(page.locator('h1')).toBeVisible();
			await page.waitForLoadState('networkidle');
			const target = (await bell(page, /unread|belum dibaca/).boundingBox())!;
			expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(48);
			await large();
			expect(await auditPage(page), path + ' ' + locale).toEqual([]);
		}
		await context.addCookies(staff);
		await page.request.put('/api/me/locale', { data: { locale } });
		await page.goto('/people');
		await large();
		await bell(page, /unread|belum dibaca/).click();
		await expect(page.getByRole('dialog').getByText(long).first()).toBeVisible();
		expect(await auditPage(page), 'staff ' + locale).toEqual([]);
	}
	for (const cookies of [staff, member]) {
		await context.addCookies(cookies);
		await page.request.put('/api/me/locale', { data: { locale: 'en' } });
	}
});

test('an ended session on a public page stays there', async ({ page, context }) => {
	await context.addCookies(member);
	const answered = page.waitForResponse(unread);
	await page.goto('/events');
	await answered;
	await expect(bell(page, /Notifications/)).toBeVisible();
	await context.clearCookies();
	const refused = page.waitForResponse(unread);
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	expect((await refused).status()).toBe(401);
	await expect(page).toHaveURL('/events');
	await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
});

test('the next person on the device never sees the number of the one before', async ({
	page,
	request,
	context
}) => {
	await context.addCookies(member);
	await approve(request, seeded.family[0].id, 'Private');
	let release = () => {};
	let fetched = () => {};
	const asked = new Promise<void>((resolve) => (fetched = resolve));
	const held = new Promise<void>((resolve) => (release = resolve));
	let first: Request | undefined;
	await page.route(unread, async (route) => {
		if (first) return route.continue();
		first = route.request();
		const response = await route.fetch();
		fetched();
		await held;
		await route.fulfill({ response });
	});
	await page.goto('/me');
	await asked;
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL('/login');
	// The same page signs the next person in, so nothing in memory is lost by a reload.
	await page.getByLabel('Email').fill(largeFamilyEmail);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByLabel('Email code').fill(await readCode(mail, largeFamilyEmail));
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.getByRole('link', { name: 'Me', exact: true }).click();
	await expect(bell(page, 'Notifications')).toBeVisible();
	const late = page.waitForResponse((response) => response.request() === first);
	release();
	expect((await (await late).json()).count).toBeGreaterThan(0);
	await expect(bell(page, 'Notifications')).toBeVisible();
	await expect(bell(page, /unread/)).toHaveCount(0);
});
