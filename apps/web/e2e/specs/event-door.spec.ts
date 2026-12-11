import { expect, test, type Page } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedEvent, setFakePaymentAccount } from '../support/events';
import { apiJson, eventTicket, guestBookingBody, staffCookies } from '../support/staff-events';
import { branchId } from '../support/worship';

test.use({ viewport: { width: 360, height: 800 }, permissions: [] });

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let usher: Awaited<ReturnType<typeof signIn>>;
let event: Awaited<ReturnType<typeof seedEvent>>;
let confirmedCode: string;
let pendingCode: string;
let otherCode: string;
const people = ['Ruth Day', 'Hannah Day', 'Sarah Day'];

test.beforeAll(async ({ request, playwright, baseURL }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const branch = await branchId(request);
	await setFakePaymentAccount(request);
	event = await seedEvent(request, branch, { title: 'Door retreat', price: 100000 });
	await apiJson(
		await request.patch('/api/event-parts/sessions/' + event.sessionId, {
			data: { startsAt: new Date(Date.now() + 20 * 60_000).toISOString() }
		})
	);
	const other = await seedEvent(request, branch, { title: 'Other concert' });
	const ticket = await eventTicket(request, event.id);
	const confirmed = await apiJson(
		await request.post('/api/events/' + event.id + '/counter-bookings', {
			data: {
				...guestBookingBody(event.sessionId, ticket, people[0], people),
				payment: {
					method: 'cash',
					amount: 300000
				}
			}
		})
	);
	confirmedCode = confirmed.ticketCode;
	const wrong = await apiJson(
		await request.post('/api/events/' + other.id + '/counter-bookings', {
			data: guestBookingBody(
				other.sessionId,
				await eventTicket(request, other.id),
				'Wrong Event Guest'
			)
		})
	);
	otherCode = wrong.ticketCode;
	const login = await playwright.request.newContext({ baseURL });
	try {
		const pending = await apiJson(
			await login.post('/api/events/' + event.id + '/bookings', {
				data: {
					...guestBookingBody(event.sessionId, ticket, 'Pending Guest'),
					guest: {
						name: 'Pending Guest',
						email: 'pending-door@example.test',
						phone: '081234567890',
						consent: true
					}
				}
			})
		);
		pendingCode = pending.ticketCode;
		usher = await staffCookies(
			request,
			login,
			mail,
			branch,
			'usher',
			'event-door-usher@example.test'
		);
	} finally {
		await login.dispose();
	}
});
test.afterAll(async () => mail?.close());
test.beforeEach(async ({ context }) => context.addCookies(usher));

async function lookUp(page: Page, code: string) {
	const input = page.getByRole('textbox', { name: 'Ticket code' });
	await input.fill(code);
	await input.press('Enter');
}

test('typing a ticket code shows three people and an usher checks in two', async ({ page }) => {
	await page.goto('/door');
	const session = page
		.getByRole('region', { name: 'Event sessions' })
		.getByRole('listitem')
		.filter({ hasText: 'Door retreat' });
	await expect(session.getByRole('link', { name: 'Counter' })).toBeVisible();
	await session.getByRole('link', { name: 'Check in', exact: true }).click();
	await lookUp(page, confirmedCode.toLowerCase());
	for (const name of people) await expect(page.getByRole('checkbox', { name })).toBeVisible();
	for (const name of people.slice(0, 2)) await page.getByRole('checkbox', { name }).check();
	await page.getByRole('button', { name: 'Check in selected' }).click();
	await expect(page.getByText('2 people checked in', { exact: true })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: people[2] })).toBeEnabled();
	await page.getByRole('searchbox', { name: 'Search booked people' }).fill(people[2]);
	await expect(page.getByRole('checkbox', { name: people[2] })).toBeVisible();
	await expect(page.getByRole('checkbox', { name: people[0] })).toHaveCount(0);
});

test('pending and wrong-event tickets have no check-in controls', async ({ page }) => {
	await page.goto('/door/sessions/' + event.sessionId);
	await lookUp(page, pendingCode);
	await expect(page.getByText('Pending', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Check in selected' })).toHaveCount(0);
	await lookUp(page, confirmedCode);
	await expect(page.getByRole('button', { name: 'Check in selected' })).toBeVisible();
	await lookUp(page, otherCode);
	await expect(page.getByText('This ticket is for Other concert')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Check in selected' })).toHaveCount(0);
	await expect(page.getByText('Wrong Event Guest')).toHaveCount(0);
});

test('a denied camera request focuses the manual code field', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: class {} });
		Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
			value: async (constraints: MediaStreamConstraints) => {
				document.documentElement.dataset.camera = JSON.stringify(constraints);
				throw new DOMException('Permission denied', 'NotAllowedError');
			}
		});
	});
	await page.goto('/door/sessions/' + event.sessionId);
	await page.getByRole('button', { name: 'Scan ticket' }).click();
	await expect(page.locator('html')).toHaveAttribute(
		'data-camera',
		'{"video":{"facingMode":"environment"}}'
	);
	await expect(page.getByRole('textbox', { name: 'Ticket code' })).toBeFocused();
	await expect(page.locator('video')).toHaveCount(0);
});

test('a QR scan stops the camera tracks and opens the booking', async ({ page }) => {
	await page.addInitScript((code) => {
		const canvas = document.createElement('canvas');
		const stream = canvas.captureStream();
		const track = stream.getVideoTracks()[0];
		const stop = track.stop.bind(track);
		track.stop = () => {
			document.documentElement.dataset.cameraStopped = 'true';
			stop();
		};
		Object.defineProperty(window, 'BarcodeDetector', {
			value: class {
				async detect() {
					return [{ rawValue: code }];
				}
			}
		});
		Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => stream });
		HTMLMediaElement.prototype.play = async function () {
			Object.defineProperty(this, 'readyState', { value: 2 });
		};
	}, confirmedCode);
	await page.goto('/door/sessions/' + event.sessionId);
	await page.getByRole('button', { name: 'Scan ticket' }).click();
	await expect(page.getByRole('checkbox', { name: people[0] })).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('data-camera-stopped', 'true');
	await expect(page.locator('video')).toHaveCount(0);
});
