import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { startAuthApi } from './auth-mail';
import { setPassword, signInWithForm } from './member';
import { familyMember } from './registration';
import { branchId, seedService } from './worship';

type Mail = Awaited<ReturnType<typeof startAuthApi>>;
export const usherEmail = 'usher-kg@example.test';
export const familyEmail = 'family-kg@example.test';
export const largeFamilyEmail = 'large-family-kg@example.test';

export function usherLogin(page: Page, mail: Mail) {
	return signInWithForm(page, mail, usherEmail);
}

async function createBranch(request: APIRequestContext, code: string, name: string) {
	const response = await request.post('/api/branches', {
		data: { code, name, city: 'Jakarta', addressLine: 'Main Street', timezone: 'Asia/Jakarta' }
	});
	expect(response.ok(), await response.text()).toBe(true);
	return (await response.json()).id as string;
}

export async function phase3Family(request: APIRequestContext, branchId: string, names: string[]) {
	const response = await request.post('/api/households', {
		data: {
			branchId,
			people: names.map((name, i) =>
				familyMember(name, { householdRelation: i ? 'other' : 'head' })
			)
		}
	});
	expect(response.ok(), await response.text()).toBe(true);
	return (await response.json()).people as { id: string; fullName: string; updatedAt: string }[];
}

async function giveLogin(
	request: APIRequestContext,
	mail: Mail,
	person: Awaited<ReturnType<typeof phase3Family>>[number],
	email: string,
	usherBranch?: string
) {
	const response = usherBranch
		? await request.post('/api/staff', {
				data: { personId: person.id, branchId: usherBranch, role: 'usher', email }
			})
		: await request.patch('/api/people/' + person.id, {
				data: { email, updatedAt: person.updatedAt }
			});
	expect(response.ok(), await response.text()).toBe(true);
	await setPassword(request, mail, email);
}

function currentService() {
	const time = new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Asia/Jakarta',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	});
	const now = Date.now();
	const start = time.format(now - 15 * 60_000);
	const end = time.format(now + 45 * 60_000);
	return {
		days: 0,
		startTime: start > time.format(now) ? '00:00' : start,
		endTime: end < '00:45' ? '23:59' : end
	};
}

export async function seedPhase3(request: APIRequestContext, mail: Mail) {
	const [jkt, sby, pi, kg] = await Promise.all([
		branchId(request, 'JKT'),
		branchId(request, 'SBY'),
		createBranch(request, 'PI', 'GRII Pondok Indah'),
		createBranch(request, 'KG', 'GRII Kelapa Gading')
	]);
	const [family, largeFamily, [usher]] = await Promise.all([
		phase3Family(request, kg, ['Andreas Wijaya', 'Cindy Wijaya', 'Daniel Wijaya']),
		phase3Family(
			request,
			kg,
			Array.from({ length: 9 }, (_, i) => `Family Member ${i + 1}`)
		),
		phase3Family(request, kg, ['Test Usher'])
	]);
	await giveLogin(request, mail, family[0], familyEmail);
	await giveLogin(request, mail, largeFamily[0], largeFamilyEmail);
	await giveLogin(request, mail, usher, usherEmail, kg);
	const [jktService, sbyService, piService, kgService] = await Promise.all(
		[jkt, sby, pi, kg].map((id, i) =>
			seedService(request, id, {
				...currentService(),
				name: ['Jakarta', 'Surabaya', 'Pondok Indah', 'Kelapa Gading'][i] + ' Service'
			})
		)
	);
	return {
		jkt,
		sby,
		pi,
		kg,
		jktService,
		sbyService,
		piService,
		kgService,
		family,
		largeFamily,
		usher
	};
}
