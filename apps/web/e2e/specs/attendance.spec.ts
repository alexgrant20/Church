import { fillDate } from '../support/date-field';
import { expect, test } from '@playwright/test';
import { signIn, startAuthApi } from '../support/auth-mail';
import { setPassword } from '../support/member';
import { familyEmail, phase3Family, seedPhase3 } from '../support/phase-3';

let mail: Awaited<ReturnType<typeof startAuthApi>>;
let fixture: Awaited<ReturnType<typeof seedPhase3>>;
const pastorEmail = 'attendance-pastor@example.test';

test.beforeAll(async ({ request }) => {
	mail = await startAuthApi();
	await signIn(request, mail);
	fixture = await seedPhase3(request, mail);
	await phase3Family(request, fixture.pi, ['Pondok Indah Visitor']);
	const [pastor] = await phase3Family(request, fixture.kg, ['Attendance Pastor']);
	const grant = await request.post('/api/staff', {
		data: { personId: pastor.id, branchId: fixture.kg, role: 'pastor', email: pastorEmail }
	});
	expect(grant.ok(), await grant.text()).toBe(true);
	await setPassword(request, mail, pastorEmail);
});
test.afterAll(async () => mail?.close());

test('pre-check-in estimates remain separate from attendance and pastors have read-only access', async ({
	page,
	browser,
	baseURL
}) => {
	await signIn(page.request, mail);
	await page.addInitScript(
		({ kg }) => {
			localStorage.setItem('grii-branch', kg);
			localStorage.setItem('grii-branch-name', 'GRII Kelapa Gading');
		},
		{ kg: fixture.kg }
	);
	await page.goto('/services');
	const cell = page.getByRole('cell').getByRole('button', { name: /Published/ });
	await cell.click();
	const sheet = page.getByRole('dialog');
	await expect(sheet.getByRole('checkbox', { name: 'Pre-check-in', exact: true })).toBeVisible();
	await sheet.getByRole('checkbox', { name: 'Pre-check-in', exact: true }).check();
	const close = new Date(Date.now() + 15 * 60_000);
	const tz = { timeZone: 'Asia/Jakarta' };
	const date = new Intl.DateTimeFormat('sv-SE', { ...tz, dateStyle: 'short' }).format(close);
	const time = new Intl.DateTimeFormat('en-GB', {
		...tz,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(close);
	const [year, month, day] = date.split('-');
	for (const [part, value] of [
		['day', day],
		['month', month],
		['year', year]
	])
		await sheet
			.getByRole('group', { name: 'Close date (optional)' })
			.getByRole('spinbutton', { name: new RegExp(part, 'i') })
			.pressSequentially(value);
	await fillDate(sheet, 'Close time (optional)', time);
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText('Service saved', { exact: true })).toBeVisible();

	const member = await browser.newPage({ baseURL });
	try {
		await signIn(member.request, mail, familyEmail);
		await member.goto('/');
		const preCheckIn = member.getByRole('region', { name: 'Who is coming?' });
		for (const person of fixture.family.slice(0, 2))
			await preCheckIn.getByLabel(person.fullName, { exact: true }).check();
		await preCheckIn.getByRole('button', { name: 'Save', exact: true }).click();
		await expect(member.getByText('Pre-check-in saved.')).toBeVisible();
		await cell.click();
		await expect(sheet.getByRole('checkbox', { name: 'Pre-check-in', exact: true })).toBeChecked();
		await sheet.getByRole('link', { name: 'Attendance' }).click();
		await expect(page.getByText('Expected 2', { exact: true })).toBeVisible();
		await expect(page.getByText('Came 0', { exact: true })).toBeVisible();
		const family = member.getByRole('region', { name: 'Next service' });
		await family.getByRole('checkbox', { name: fixture.family[2].fullName }).first().uncheck();
		await family.getByRole('button', { name: 'Check in', exact: true }).click();
		await expect(member.getByText('2 people checked in')).toBeVisible();
	} finally {
		await member.close();
	}

	const report = '/services/' + fixture.kgService + '/attendance';
	// The visitor's Home Branch is not this branch: the picker searches the whole church.
	const picker = page.getByRole('combobox', { name: 'Person', exact: true });
	await picker.click();
	await page.keyboard.type('Pondok Indah Visitor');
	await page.getByRole('option', { name: /Pondok Indah Visitor/ }).click();
	await page.getByRole('button', { name: 'Add check-in' }).click();
	await expect(page.getByText('GRII Kelapa Gading 2', { exact: true })).toBeVisible();
	await expect(page.getByText('GRII Pondok Indah 1', { exact: true })).toBeVisible();
	await expect(page.getByText('Came 3', { exact: true })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(3);
	await expect(picker).toHaveValue('');

	const walkIns = page.getByRole('textbox', { name: 'Expected walk-ins' });
	await walkIns.fill('4');
	await page.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(page.getByText('Saved', { exact: true })).toBeVisible();
	await page.reload();
	await expect(walkIns).toHaveValue('4');

	const pastor = await browser.newPage({ baseURL });
	try {
		await signIn(pastor.request, mail, pastorEmail);
		await pastor.goto(report);
		await expect(pastor.getByText('Came 3', { exact: true })).toBeVisible();
		await expect(pastor.getByText('Pondok Indah Visitor', { exact: true })).toBeVisible();
		await expect(pastor.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
		await expect(pastor.getByRole('button', { name: 'Add check-in' })).toHaveCount(0);
	} finally {
		await pastor.close();
	}
});
