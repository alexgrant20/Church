import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { password } from './auth-account';
import { readCode, type startAuthApi } from './auth-mail';
import { jakarta, nik } from './identity';

type Mail = Awaited<ReturnType<typeof startAuthApi>>;

let families = 0;

export const bornYearsAgo = (years: number) => {
	const date = new Date(Date.now() - Math.round(years * 365.25 + 10) * 86_400_000);
	return date.toISOString().slice(0, 10);
};

const person = (fullName: string, years: number, householdRelation: string) => ({
	fullName,
	sex: 'female',
	birthDate: bornYearsAgo(years),
	addressLine: '3 Member Street',
	...jakarta,
	householdRelation,
	identityType: 'nik',
	identityNumber: nik()
});

// parent 40 and teen 16 get member logins; spouse 43, child 10, toddler 2 (no NIK) do not.
export async function seedMemberFamily(staff: APIRequestContext, mail: Mail, branchId: string) {
	const tag = `${Date.now()}${++families}`;
	const names = ['Parent', 'Spouse', 'Child', 'Teen', 'Toddler'].map((n) => `${n} ${tag}`);
	const response = await staff.post('/api/households', {
		data: {
			branchId,
			people: [
				person(names[0], 40, 'head'),
				person(names[1], 43, 'spouse'),
				person(names[2], 10, 'child'),
				person(names[3], 16, 'child'),
				person(names[4], 2, 'child')
			]
		}
	});
	expect(response.ok()).toBe(true);
	const { people } = (await response.json()) as {
		people: { id: string; fullName: string; updatedAt: string }[];
	};
	const emails = { parent: `parent${tag}@example.test`, teen: `teen${tag}@example.test` };
	for (const [index, email] of [
		[0, emails.parent],
		[3, emails.teen]
	] as const) {
		const { id, updatedAt } = people[index];
		const saved = await staff.patch(`/api/people/${id}`, { data: { email, updatedAt } });
		expect(saved.ok()).toBe(true);
		await setPassword(staff, mail, email);
	}
	// Staff cannot register a toddler without a number; older records can lack one.
	const baby = people[4];
	const cleared = await staff.patch(`/api/people/${baby.id}`, {
		data: { identityType: null, identityNumber: null, updatedAt: baby.updatedAt }
	});
	expect(cleared.ok()).toBe(true);
	const [parent, spouse, child, teen, toddler] = people;
	return { names, emails, ids: { parent, spouse, child, teen, toddler } };
}

export async function setPassword(request: APIRequestContext, mail: Mail, email: string) {
	expect((await request.post('/api/auth/password', { data: { email } })).ok()).toBe(true);
	const code = await readCode(mail, email);
	const verified = await request.post('/api/auth/password/verify', { data: { code, password } });
	expect(verified.ok()).toBe(true);
}

export async function signInWithForm(page: Page, mail: Mail, email: string) {
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Continue' }).click();
	await page.getByLabel('Email code').fill(await readCode(mail, email));
	await page.getByRole('button', { name: 'Sign in' }).click();
}
