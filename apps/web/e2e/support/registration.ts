import { expect, type APIRequestContext } from '@playwright/test';
import { readCode, type startAuthApi } from './auth-mail';
import { jakarta, nik } from './identity';

type Mail = Awaited<ReturnType<typeof startAuthApi>>;

let emails = 0;

export function familyMember(fullName: string, extra: object = {}) {
	return {
		fullName,
		sex: 'female',
		birthDate: '1985-01-01',
		addressLine: '5 Queue Street',
		...jakarta,
		identityType: 'nik',
		identityNumber: nik(),
		householdRelation: 'spouse',
		isRegistrant: false,
		...extra
	};
}

export async function linkToken(staff: APIRequestContext, branchId: string) {
	const response = await staff.get(`/api/branches/${branchId}/registration-link`);
	expect(response.ok()).toBe(true);
	return (await response.json()).token as string;
}

// A fresh request context per family, so its challenge cookie never mixes with staff cookies.
export async function submitFamily(
	publicRequest: APIRequestContext,
	mail: Mail,
	token: string,
	people: object[]
) {
	const email = `family${Date.now()}${++emails}@example.test`;
	const headers = { 'x-forwarded-for': `10.0.${emails >> 8}.${emails & 255}` };
	expect(
		(await publicRequest.post(`/api/register/${token}/code`, { data: { email }, headers })).status()
	).toBe(202);
	const code = await readCode(mail, email);
	expect(
		(
			await publicRequest.post(`/api/register/${token}/code/verify`, { data: { code }, headers })
		).ok()
	).toBe(true);
	const submitted = await publicRequest.post(`/api/register/${token}`, {
		data: { people },
		headers
	});
	expect(submitted.status()).toBe(201);
	return email;
}

export async function requestLogin(
	publicRequest: APIRequestContext,
	mail: Mail,
	memberId: string,
	birthDate: string
) {
	const email = `login${Date.now()}${++emails}@example.test`;
	expect((await publicRequest.post('/api/login-requests/code', { data: { email } })).status()).toBe(
		202
	);
	const code = await readCode(mail, email);
	await publicRequest.post('/api/login-requests/code/verify', { data: { code } });
	expect(
		(await publicRequest.post('/api/login-requests', { data: { memberId, birthDate } })).status()
	).toBe(202);
	return email;
}
