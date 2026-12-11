import { expect, type APIRequestContext } from '@playwright/test';
import { signIn, type startAuthApi } from './auth-mail';
import { setPassword } from './member';
import { phase3Family } from './phase-3';

export async function apiJson(response: Awaited<ReturnType<APIRequestContext['get']>>) {
	expect(response.ok(), await response.text()).toBe(true);
	return response.json();
}

export async function eventTicket(request: APIRequestContext, eventId: string) {
	const event = await apiJson(await request.get('/api/events/' + eventId));
	return event.ticketTypes[0].id as string;
}

export async function staffCookies(
	request: APIRequestContext,
	login: APIRequestContext,
	mail: Awaited<ReturnType<typeof startAuthApi>>,
	branchId: string,
	role: 'pastor' | 'branch_admin' | 'usher',
	email: string
) {
	const [staff] = await phase3Family(request, branchId, ['Booking Staff']);
	await apiJson(
		await request.post('/api/staff', { data: { personId: staff.id, branchId, role, email } })
	);
	await setPassword(request, mail, email);
	return signIn(login, mail, email);
}

export function guestBookingBody(
	sessionId: string,
	ticketTypeId: string,
	name: string,
	people = [name]
) {
	return {
		sessionId,
		guest: { name },
		people: people.map((name) => ({ name, ticketTypeId, addOns: [], answers: [] })),
		answers: []
	};
}
