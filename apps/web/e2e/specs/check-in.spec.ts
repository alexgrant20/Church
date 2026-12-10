import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { familyEmail, largeFamilyEmail, seedPhase3 } from '../support/phase-3';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let fixture: Awaited<ReturnType<typeof seedPhase3>>;

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	fixture = await seedPhase3(request, mail);
});
test.afterAll(async () => mail?.close());

test('one tap checks in three people and reload shows each checked in', async ({
	page,
	request
}) => {
	await signIn(page.request, mail, familyEmail);
	await signIn(request, mail);
	await page.clock.install();
	await page.goto('/');
	const service = page.getByRole('region', { name: 'Next service' });
	await expect(service.getByRole('checkbox', { checked: true })).toHaveCount(3);
	await service.getByRole('button', { name: 'Check in', exact: true }).click();
	await expect(page.getByText('3 people checked in', { exact: true })).toBeVisible();
	await expect(service.getByRole('button', { name: 'Checked in', exact: true })).toBeDisabled();
	const undo = await request.delete('/api/services/' + fixture.kgService + '/attendance', {
		data: { personId: fixture.family[2].id }
	});
	expect(undo.ok(), await undo.text()).toBe(true);
	await page.clock.fastForward(60_000);
	await expect(
		service.getByRole('checkbox', { name: fixture.family[2].fullName, checked: true })
	).toBeVisible();
	await service.getByRole('button', { name: 'Check in', exact: true }).click();
	await expect(service.getByRole('button', { name: 'Checked in', exact: true })).toBeDisabled();
	await page.reload();
	await expect(service.getByText('Checked in', { exact: true })).toHaveCount(4);
	await expect(service.getByRole('button', { name: 'Checked in', exact: true })).toBeDisabled();
});

test('nine people all fit at 200% text size and check in in one tap', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await signIn(page.request, mail, largeFamilyEmail);
	await page.goto('/');
	await page.addStyleTag({ content: 'html { font-size: 200%; }' });
	const service = page.getByRole('region', { name: 'Next service' });
	await expect(service.getByRole('checkbox', { checked: true })).toHaveCount(9);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
	await service.getByRole('button', { name: 'Check in', exact: true }).click();
	await expect(page.getByText('9 people checked in', { exact: true })).toBeVisible();
});

test('an open Home page refreshes at the check-in boundary and keeps the service at 09:10', async ({
	page
}) => {
	await signIn(page.request, mail, familyEmail);
	const card = await (await page.request.get('/api/me/check-in')).json();
	const instant = (time: string) => `2026-12-13T${time}:00+07:00`;
	await page.clock.install({ time: new Date(instant('06:59')) });
	let open = false;
	await page.route('**/api/me/check-in', (route) =>
		route.fulfill({
			json: {
				...card,
				open,
				opensAt: instant('07:00'),
				closesAt: instant('10:00'),
				service: {
					...card.service,
					name: 'Morning Service',
					startsAt: instant('08:00'),
					endsAt: instant('10:00')
				},
				household: card.household.map((person: { checkedIn: boolean }) => ({
					...person,
					checkedIn: false
				}))
			}
		})
	);
	const initial = page.waitForResponse('**/api/me/check-in');
	await page.goto('/');
	await initial;
	await expect(page.getByRole('heading', { name: 'Next service' })).toBeVisible();
	const button = page.getByRole('button', { name: 'Check in', exact: true });
	await expect(button).toBeHidden();
	open = true;
	const refreshed = page.waitForResponse('**/api/me/check-in');
	await page.clock.fastForward(60_000);
	await refreshed;
	await expect(button).toBeVisible();
	await page.clock.setSystemTime(new Date(instant('09:10')));
	await page.clock.fastForward(60_000);
	await expect(page.getByRole('heading', { name: 'Morning Service' })).toBeVisible();
	await expect(button).toBeVisible();
});
