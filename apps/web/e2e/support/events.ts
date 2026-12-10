import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { EventInput } from '@grii/shared';

export async function postEventFixture(request: APIRequestContext, path: string, data?: unknown) {
	const response = await request.post('/api/events' + path, { data });
	expect(response.ok(), await response.text()).toBe(true);
	return response.json();
}

export const eventDate = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export async function seedEvent(
	request: APIRequestContext,
	branchId: string,
	options: {
		title: string;
		days?: number;
		fields?: Partial<EventInput>;
		price?: number;
		tickets?: { name: string; price: number; sort?: number; minAge?: number }[];
		capacity?: number;
		questions?: boolean;
	}
) {
	const days = options.days ?? 3;
	const { id } = await postEventFixture(request, '', {
		branchId,
		title: options.title,
		location: 'Main hall',
		description: '**Join us in the main hall.**',
		bookingOpensAt: eventDate(-1),
		bookingClosesAt: eventDate(1),
		...options.fields
	});
	const path = '/' + id;
	const session = await postEventFixture(request, path + '/sessions', {
		name: 'Main session',
		startsAt: eventDate(days),
		endsAt: eventDate(days + 1),
		capacity: options.capacity
	});
	const tickets = options.tickets ?? [{ name: 'Admission', price: options.price ?? 0 }];
	for (const ticket of tickets) await postEventFixture(request, path + '/ticket-types', ticket);
	if (options.questions) {
		await postEventFixture(request, path + '/add-ons', { name: 'Church bus', price: 0 });
		await postEventFixture(request, path + '/questions', {
			label: 'Allergies',
			kind: 'text',
			perPerson: true,
			required: true
		});
	}
	await postEventFixture(request, path + '/publish');
	return { id: id as string, sessionId: session.id as string };
}

export async function setFakePaymentAccount(request: APIRequestContext) {
	const response = await request.put('/api/payment-accounts', {
		data: {
			branchId: null,
			clientKey: 'fixture-client',
			serverKey: 'fixture-server',
			isProduction: false
		}
	});
	expect(response.ok(), await response.text()).toBe(true);
}

export async function runHolds(request: APIRequestContext, now: string) {
	const response = await request.post('/api/test/jobs/holds', { data: { now } });
	expect(response.ok(), await response.text()).toBe(true);
}

export async function beginMemberBooking(
	page: Page,
	eventId: string,
	people: string[] = ['Andreas Wijaya']
) {
	await page.goto('/events/' + eventId + '/book');
	for (const name of people) await page.getByRole('checkbox', { name }).check();
	await page.getByRole('button', { name: 'Next' }).click();
	await page.getByRole('button', { name: 'Next' }).click();
}
