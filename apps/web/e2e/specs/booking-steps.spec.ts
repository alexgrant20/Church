import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { seedEvent } from '../support/events';
import { familyEmail, seedPhase3 } from '../support/phase-3';
import { auditPage } from '../support/style-audit';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let withQuestions: string;
let withoutQuestions: string;
const people = ['Andreas Wijaya', 'Cindy Wijaya', 'Daniel Wijaya'];
test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	const { kg } = await seedPhase3(request, mail);
	withQuestions = (await seedEvent(request, kg, { title: 'Family retreat', questions: true })).id;
	withoutQuestions = (
		await seedEvent(request, kg, {
			title: 'Six tickets',
			tickets: Array.from({ length: 6 }, (_, i) => ({
				name: 'Admission type ' + (i + 1),
				price: 0,
				sort: i
			}))
		})
	).id;
});
test.afterAll(async () => mail?.close());

test('the Who step shows a household age error and an unmapped validation error', async ({
	page
}) => {
	await signIn(page.request, mail, familyEmail);
	await page.route('**/api/events/' + withoutQuestions + '/bookings', (route) =>
		route.fulfill({
			status: 400,
			json: {
				code: 'error_invalid',
				fields: { 'people.0.birthDate': 'error_age_range', 'answers.0.value': 'error_required' }
			}
		})
	);
	await page.goto('/events/' + withoutQuestions + '/book');
	const person = page.getByRole('checkbox', { name: 'Andreas Wijaya' });
	await person.check();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('combobox', { name: /Ticket for Andreas Wijaya/ }).click();
	await page.getByRole('option', { name: /Admission type 1/ }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Book', exact: true }).click();
	await expect(page.getByText('Step 1 of 3')).toBeVisible();
	await expect(person).toHaveAccessibleDescription("This ticket does not fit the person's age.");
	await expect(
		page.getByRole('alert').filter({ hasText: 'This field is required.' })
	).toBeVisible();
	await expect(
		page.getByText("This ticket does not fit the person's age.", { exact: true })
	).toHaveCount(1);
});

test('a member books three people with the bus and allergies; duplicate booking identifies the person', async ({
	page
}) => {
	await signIn(page.request, mail, familyEmail);
	const path = '/events/' + withQuestions + '/book';
	await page.goto(path);
	for (const name of people) await page.getByRole('checkbox', { name }).check();
	await page.getByRole('button', { name: 'Next' }).click();
	await page
		.getByRole('checkbox', { name: /Church bus/ })
		.first()
		.check();
	await page.getByRole('button', { name: 'Next' }).click();
	for (const name of people) await page.getByLabel('Allergies — ' + name).fill('None');
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.getByText('Church bus', { exact: false })).toBeVisible();
	await page.getByRole('button', { name: 'Back' }).click();
	await expect(page.getByLabel('Allergies — Cindy Wijaya')).toHaveValue('None');
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Book', exact: true }).click();
	await expect(page.getByText('Ticket code', { exact: true })).toBeVisible();
	await page.goto(path);
	await page.getByRole('checkbox', { name: 'Andreas Wijaya' }).check();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByLabel('Allergies — Andreas Wijaya').fill('None');
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Book', exact: true }).click();
	await expect(page.getByText('Step 1 of 4')).toBeVisible();
	await expect(page.getByText('Already booked', { exact: true })).toBeVisible();
});

test('six ticket types stack on a 360px phone and the questionless flow has three steps', async ({
	page
}) => {
	await page.setViewportSize({ width: 360, height: 760 });
	await signIn(page.request, mail, familyEmail);
	await page.goto('/events/' + withoutQuestions);
	const rows = page.getByRole('listitem').filter({ hasText: /Admission type/ });
	await expect(rows).toHaveCount(6);
	for (const row of await rows.all()) {
		const bounds = await row.evaluate((element) => {
			const [name, price] = element.children;
			return {
				row: element.getBoundingClientRect().width,
				parent: element.parentElement!.getBoundingClientRect().width,
				nameBottom: name.getBoundingClientRect().bottom,
				priceTop: price.getBoundingClientRect().top
			};
		});
		expect(bounds.row).toBe(bounds.parent);
		expect(bounds.priceTop).toBeGreaterThanOrEqual(bounds.nameBottom);
	}
	expect(await auditPage(page)).toEqual([]);
	await page.getByRole('link', { name: 'Book', exact: true }).click();
	await expect(page.getByText('Step 1 of 3')).toBeVisible();
	await page.getByRole('checkbox', { name: 'Andreas Wijaya' }).check();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.addStyleTag({ content: 'html { font-size: 200%; }' });
	expect(await auditPage(page)).toEqual([]);
	const nav = page.getByRole('navigation', { name: 'Member navigation' });
	const lines = await nav.getByRole('link').evaluateAll((links) =>
		links.map((link) => {
			const range = document.createRange();
			range.setStartAfter(link.querySelector('svg')!);
			range.setEndAfter(link.lastChild!);
			return [...range.getClientRects()].filter(({ width }) => width > 0).length;
		})
	);
	expect(lines).toHaveLength(4);
	for (const count of lines) expect(count).toBeLessThanOrEqual(2);
});
