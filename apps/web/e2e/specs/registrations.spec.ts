import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import { branchEmail } from '../support/auth-account';
import { signIn, startAuthApi } from '../support/auth-mail';
import { jakarta, nik } from '../support/identity';
import { setPassword } from '../support/member';
import { familyMember, linkToken, requestLogin, submitFamily } from '../support/registration';
import { AUDIT_MATRIX, auditPage } from '../support/style-audit';

type Cookies = Awaited<ReturnType<typeof signIn>>;
let mail: Awaited<ReturnType<typeof startAuthApi>>;
let staff: APIRequestContext;
let visitor: APIRequestContext;
let superCookies: Cookies;
let branchCookies: Cookies;
let jktId: string;
let sbyId: string;

test.beforeAll(async ({ playwright, baseURL }) => {
	mail = await startAuthApi();
	staff = await playwright.request.newContext({ baseURL });
	visitor = await playwright.request.newContext({ baseURL });
	branchCookies = await signIn(staff, mail, branchEmail);
	sbyId = (await (await staff.get('/api/auth/me')).json()).roles[0].branchId;
	superCookies = await signIn(staff, mail);
	const branches = await (await staff.get('/api/branches')).json();
	jktId = branches.items.find((b: { name: string }) => b.name === 'Test branch').id;
});
test.afterAll(async () => {
	await staff?.dispose();
	await visitor?.dispose();
	await mail?.close();
});

async function branchAdminPage(browser: Browser) {
	const context = await browser.newContext();
	await context.addCookies(branchCookies);
	return context.newPage();
}

async function register(branchId: string, people: object[]) {
	await submitFamily(visitor, mail, await linkToken(staff, branchId), people);
}

test('a branch admin sees only their branch queue and opens a family', async ({ browser }) => {
	await register(sbyId, [
		familyMember('Surabaya Family', { householdRelation: 'head', isRegistrant: true })
	]);
	await register(jktId, [
		familyMember('Jakarta Family', { householdRelation: 'head', isRegistrant: true })
	]);
	const page = await branchAdminPage(browser);
	await page.goto('/registrations');
	await expect(page.getByRole('heading', { name: 'Registrations', level: 1 })).toBeVisible();
	const row = page.getByRole('row').filter({ hasText: 'Surabaya Family' });
	await expect(row).toContainText('New family');
	await expect(page.getByText('Jakarta Family')).toHaveCount(0);
	await row.getByRole('link', { name: 'Surabaya Family' }).click();
	await expect(page.getByRole('heading', { name: 'Surabaya Family', level: 1 })).toBeVisible();
	await page.close();
});

test('rotating the link replaces the URL and the old link stops working', async ({ browser }) => {
	const page = await branchAdminPage(browser);
	await page.goto('/registrations');
	const url = page.getByTestId('registration-url');
	await expect(url).toContainText('/register/');
	const before = (await url.textContent())!;
	await page.getByRole('button', { name: 'Rotate link' }).click();
	const confirm = page.getByRole('alertdialog', {
		name: 'Rotate the registration link for Second branch?'
	});
	await confirm.getByRole('button', { name: 'Rotate link' }).click();
	await expect(url).not.toHaveText(before);
	const oldToken = before.split('/register/')[1];
	expect((await visitor.get('/api/register/' + oldToken)).status()).toBe(404);
	await page.emulateMedia({ media: 'print' });
	await expect(page.getByRole('navigation')).toBeHidden();
	await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
	await expect(page.getByRole('tab', { name: 'Login requests' })).toBeHidden();
	await page.close();
});

async function addPerson(fullName: string) {
	const created = await staff.post('/api/households', {
		data: {
			branchId: sbyId,
			people: [
				{
					fullName,
					sex: 'male',
					birthDate: '1970-03-04',
					addressLine: '1 Street',
					...jakarta,
					identityType: 'nik',
					identityNumber: nik(),
					householdRelation: 'head'
				}
			]
		}
	});
	const personId = (await created.json()).people[0].id;
	return (await (await staff.get('/api/people/' + personId)).json()) as {
		id: string;
		memberId: string;
	};
}

test('approving a login request removes the row', async ({ browser }) => {
	const { memberId } = await addPerson('Login Seeker');
	await requestLogin(visitor, mail, memberId, '1970-03-04');
	const page = await branchAdminPage(browser);
	await page.goto('/registrations?tab=login-requests');
	const row = page.getByRole('row').filter({ hasText: 'Login Seeker' });
	await expect(row).toContainText(memberId);
	await row.getByRole('button', { name: 'Approve' }).click();
	await expect(page.getByText('Login request approved')).toBeVisible();
	await expect(row).toHaveCount(0);
	await page.close();
});

test('a login request someone else decided leaves the list and the numbers', async ({
	browser
}) => {
	for (const name of ['Decided Approve', 'Decided Decline']) {
		const { memberId } = await addPerson(name);
		await requestLogin(visitor, mail, memberId, '1970-03-04');
	}
	const page = await branchAdminPage(browser);
	await page.goto('/registrations?tab=login-requests');
	const tab = page.getByRole('tab', { name: /^Login requests/ });
	const row = (name: string) => page.getByRole('row').filter({ hasText: name });
	await expect(row('Decided Approve')).toBeVisible();
	await expect(row('Decided Decline')).toBeVisible();
	const before = Number((await tab.textContent())!.match(/\((\d+)\)/)![1]);
	const { items } = await (await staff.get('/api/login-requests?limit=100')).json();
	const decide = async (name: string) => {
		const { id } = items.find((item: { fullName: string }) => item.fullName === name);
		const data = { reason: 'Test.' };
		expect((await staff.post(`/api/login-requests/${id}/decline`, { data })).ok()).toBe(true);
	};
	const changed = page.getByText('Someone else changed this.');

	await decide('Decided Approve');
	await row('Decided Approve').getByRole('button', { name: 'Approve' }).click();
	await expect(changed).toBeVisible();
	await expect(row('Decided Approve')).toHaveCount(0);
	await expect(tab).toContainText(`(${before - 1})`);

	await decide('Decided Decline');
	await row('Decided Decline').getByRole('button', { name: 'Decline' }).click();
	const dialog = page.getByRole('alertdialog');
	await dialog.getByLabel('Reason').fill('Please visit the church office.');
	await dialog.getByRole('button', { name: 'Decline request' }).click();
	await expect(dialog).toHaveCount(0);
	await expect(row('Decided Decline')).toHaveCount(0);
	await page.close();
});

test('approving a new family adds its people to the register', async ({ page, context }) => {
	await context.addCookies(superCookies);
	await register(jktId, [
		familyMember('Approve Head', { householdRelation: 'head', isRegistrant: true }),
		familyMember('Approve Spouse')
	]);
	await page.goto('/registrations');
	await page.getByRole('link', { name: 'Approve Head' }).click();
	await page.getByRole('button', { name: 'Approve', exact: true }).click();
	await expect(page.getByText('Registration approved')).toBeVisible();
	await expect(page).toHaveURL(/\/registrations$/);
	await expect(page.getByRole('link', { name: 'Approve Head' })).toHaveCount(0);
	await page.goto('/people');
	await page.getByLabel('Search people').fill('Approve Spouse');
	await expect(page.getByRole('link', { name: 'Approve Spouse' })).toBeVisible();
});

test('the same family is compared and only the baby is added', async ({ page, context }) => {
	await context.addCookies(superCookies);
	const number = nik();
	const created = await staff.post('/api/households', {
		data: {
			branchId: jktId,
			people: [
				{
					fullName: 'Known Parent',
					sex: 'female',
					birthDate: '1980-02-02',
					addressLine: '1 Street',
					...jakarta,
					identityType: 'nik',
					identityNumber: number,
					householdRelation: 'head'
				}
			]
		}
	});
	expect(created.ok()).toBe(true);
	const baby = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
	await register(jktId, [
		familyMember('known  parent', {
			householdRelation: 'head',
			isRegistrant: true,
			identityNumber: number,
			birthDate: '1980-02-02'
		}),
		familyMember('New Baby', {
			householdRelation: 'child',
			birthDate: baby,
			identityType: null,
			identityNumber: null
		})
	]);
	await page.goto('/registrations');
	await page.getByRole('link', { name: 'known  parent' }).click();
	await expect(page.getByText(/Matches Known Parent GRII-/)).toBeVisible();
	const compare = page.getByRole('table', { name: /Known Parent/ });
	await expect(compare.getByRole('row').filter({ hasText: 'Identity number' })).toContainText(
		'•'.repeat(12) + number.slice(-4)
	);
	expect(await page.content()).not.toContain(number);
	await expect(compare.getByRole('row').filter({ hasText: 'Full name' })).toContainText(
		'known  parent'
	);
	await page.getByRole('button', { name: 'Add to this family' }).click();
	await expect(page.getByText('Registration approved')).toBeVisible();
	const search = async (q: string) =>
		(await (await staff.get(`/api/people?q=${encodeURIComponent(q)}&branchId=${jktId}`)).json())
			.items as { fullName: string }[];
	expect(await search('New Baby')).toHaveLength(1);
	expect(await search('known  parent')).toHaveLength(0);
});

test('a number that belongs to someone else can only be declined', async ({ page, context }) => {
	await context.addCookies(superCookies);
	const number = nik();
	const person = familyMember('Number Owner', {
		householdRelation: 'head',
		isRegistrant: undefined,
		identityNumber: number
	});
	const created = await staff.post('/api/households', {
		data: { branchId: jktId, people: [person] }
	});
	expect(created.ok()).toBe(true);
	await register(jktId, [
		familyMember('Number Borrower', {
			householdRelation: 'head',
			isRegistrant: true,
			identityNumber: number
		})
	]);
	await page.goto('/registrations');
	await page.getByRole('link', { name: 'Number Borrower' }).click();
	await expect(page.getByText('Name or birth date does not match the register')).toBeVisible();
	await expect(page.getByText(/belongs to someone with another name/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Decline' })).toBeVisible();
	await expect(page.getByRole('button', { name: /Approve|Add to this family/ })).toHaveCount(0);
});

test('people from different households cannot be approved together', async ({ page, context }) => {
	await context.addCookies(superCookies);
	const one = nik();
	const two = nik();
	for (const [name, number] of [
		['Split One', one],
		['Split Two', two]
	]) {
		await staff.post('/api/households', {
			data: {
				branchId: jktId,
				people: [
					{
						fullName: name,
						sex: 'male',
						birthDate: '1985-01-01',
						addressLine: '1 Street',
						...jakarta,
						identityType: 'nik',
						identityNumber: number,
						householdRelation: 'head'
					}
				]
			}
		});
	}
	await register(jktId, [
		familyMember('Split One', {
			householdRelation: 'head',
			isRegistrant: true,
			identityNumber: one
		}),
		familyMember('Split Two', { identityNumber: two })
	]);
	await page.goto('/registrations');
	await page.getByRole('link', { name: 'Split One' }).click();
	await expect(
		page.getByText('These people belong to different households. Decline with a reason.')
	).toBeVisible();
	await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);
});

test('a decision made in another tab asks to reload', async ({ page, context }) => {
	await context.addCookies(superCookies);
	await register(jktId, [
		familyMember('Two Tab Family', { householdRelation: 'head', isRegistrant: true })
	]);
	await page.goto('/registrations');
	await page.getByRole('link', { name: 'Two Tab Family' }).click();
	await expect(page.getByRole('heading', { name: 'Two Tab Family', level: 1 })).toBeVisible();
	const id = page.url().split('/').pop()!;
	const declined = await staff.post(`/api/registrations/${id}/decline`, {
		data: { reason: 'Duplicate.' }
	});
	expect(declined.ok()).toBe(true);
	await page.getByRole('button', { name: 'Approve', exact: true }).click();
	await expect(
		page.getByText('Someone else changed this. Reload to see the latest.')
	).toBeVisible();
	await expect(page.getByText('This registration was already decided.')).toBeVisible();
});

test('declining asks for a reason', async ({ page, context }) => {
	await context.addCookies(superCookies);
	await register(jktId, [
		familyMember('Decline Family', { householdRelation: 'head', isRegistrant: true })
	]);
	await page.goto('/registrations');
	await page.getByRole('link', { name: 'Decline Family' }).click();
	await page.getByRole('button', { name: 'Decline', exact: true }).click();
	const dialog = page.getByRole('alertdialog', {
		name: 'Decline the registration from Decline Family?'
	});
	await dialog.getByRole('button', { name: 'Decline registration' }).click();
	await expect(dialog.getByLabel('Reason')).toHaveAccessibleDescription(/required/);
	await dialog.getByLabel('Reason').fill('Please visit the church office.');
	await dialog.getByRole('button', { name: 'Decline registration' }).click();
	await expect(page.getByText('Registration declined')).toBeVisible();
});

async function emptyQueues() {
	for (const [path, list] of [
		['/api/registrations', await (await staff.get('/api/registrations?limit=100')).json()],
		['/api/login-requests', await (await staff.get('/api/login-requests?limit=100')).json()]
	])
		for (const { id } of list.items)
			await staff.post(`${path}/${id}/decline`, { data: { reason: 'Test.' } });
}

test('the menu and the tabs count what waits, and follow decisions and the branch', async ({
	page,
	context
}) => {
	await emptyQueues();
	await context.addCookies(superCookies);
	await page.goto('/registrations');
	const menu = page.getByRole('navigation', { name: 'Menu' });
	const tab = (name: string) => page.getByRole('tab', { name, exact: true });
	await expect(page.getByText('No registrations are waiting.')).toBeVisible();
	await expect(menu.getByRole('link', { name: 'Registrations', exact: true })).toBeVisible();
	await expect(tab('Registrations')).toBeVisible();

	const family = { householdRelation: 'head', isRegistrant: true };
	await register(jktId, [familyMember('Counted Family', family)]);
	await register(sbyId, [familyMember('Other Branch Family', family)]);
	const { memberId } = await addPerson('Counted Seeker');
	await requestLogin(visitor, mail, memberId, '1970-03-04');
	await menu.getByRole('link', { name: 'People' }).click();
	await menu.getByRole('link', { name: 'Registrations (3)' }).click();
	await expect(tab('Registrations (2)')).toBeVisible();
	await tab('Login requests (1)').click();
	const row = page.getByRole('row').filter({ hasText: 'Counted Seeker' });
	await row.getByRole('button', { name: 'Approve' }).click();
	await expect(menu.getByRole('link', { name: 'Registrations (2)' })).toBeVisible();
	await expect(tab('Login requests')).toBeVisible();

	await tab('Registrations (2)').click();
	await page.getByRole('link', { name: 'Counted Family' }).click();
	await page.getByRole('button', { name: 'Decline', exact: true }).click();
	const dialog = page.getByRole('alertdialog');
	await dialog.getByLabel('Reason').fill('Please visit the church office.');
	await dialog.getByRole('button', { name: 'Decline registration' }).click();
	await expect(menu.getByRole('link', { name: 'Registrations (1)' })).toBeVisible();

	await page.getByRole('combobox', { name: 'Branch' }).click();
	await page.getByRole('option', { name: 'Test branch' }).click();
	await expect(menu.getByRole('link', { name: 'Registrations', exact: true })).toBeVisible();
	await expect(tab('Registrations')).toBeVisible();
});

test('on a phone the menu button says how many wait', async ({ page, context }) => {
	await emptyQueues();
	await context.addCookies(superCookies);
	await page.setViewportSize({ width: 360, height: 760 });
	await page.goto('/people');
	await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
	await register(jktId, [
		familyMember('Phone Family', { householdRelation: 'head', isRegistrant: true })
	]);
	await page.reload();
	const button = page.getByRole('button', { name: 'Menu, 1 waiting' });
	await expect(button.getByTestId('waiting-dot')).toBeVisible();
	expect(await auditPage(page)).toEqual([]);
	await button.click();
	await expect(page.getByRole('link', { name: 'Registrations (1)' })).toBeVisible();
});

test('a pastor is not told, and nothing is asked for them', async ({
	page,
	context,
	playwright,
	baseURL
}) => {
	const pastor = 'counting-pastor@example.test';
	const { id } = await addPerson('Counting Pastor');
	const granted = await staff.post('/api/staff', {
		data: { personId: id, email: pastor, role: 'pastor', branchId: sbyId }
	});
	expect(granted.ok(), await granted.text()).toBe(true);
	await setPassword(staff, mail, pastor);
	const other = await playwright.request.newContext({ baseURL });
	await context.addCookies(await signIn(other, mail, pastor));
	await other.dispose();
	const asked: string[] = [];
	page.on('request', (request) => asked.push(request.url()));
	await page.goto('/people');
	await expect(page.getByRole('heading', { name: 'People', level: 1 })).toBeVisible();
	await page.waitForLoadState('networkidle');
	await expect(page.getByRole('link', { name: /Registrations/ })).toHaveCount(0);
	expect(asked.filter((url) => url.includes('pending-count'))).toEqual([]);
});

for (const { width, theme } of AUDIT_MATRIX) {
	test(`registrations screens at ${width}px in ${theme} mode`, async ({ page, context }) => {
		await context.addCookies(superCookies);
		await register(jktId, [
			familyMember('Audit Family', { householdRelation: 'head', isRegistrant: true })
		]);
		await page.setViewportSize({ width, height: 812 });
		await page.emulateMedia({ colorScheme: theme });
		await page.goto('/registrations');
		await expect(page.getByRole('link', { name: 'Audit Family' }).first()).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
		// The audit focuses every tab, and focus selects a tab.
		await page.getByRole('tab', { name: 'Registrations' }).click();
		await page.getByRole('link', { name: 'Audit Family' }).first().click();
		await expect(page.getByRole('heading', { name: 'Audit Family', level: 1 })).toBeVisible();
		expect(await auditPage(page)).toEqual([]);
	});
}
