import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { roleAssignments } from '../../db/schema';
import { resetDb, withTestApp } from '../../db/test-setup';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import { eventFields, makeEvent, sessionFields } from '../event/setup/test-fixtures';
import { makeService } from './test-fixtures';
import { pendingBooking, usherCookie } from '../payment/test-fixtures';

beforeEach(resetDb);

test('an usher-only session cannot use staff routes or write another household photo', async () => {
	const { branchId, personId, cookie } = await signIn();
	const eventId = await makeEvent(cookie, branchId);
	const event = 'events/' + eventId;
	const parts = [
		['sessions', sessionFields],
		['ticket-types', { name: 'General', price: 0 }],
		['add-ons', { name: 'Bus', price: 0 }],
		['questions', { label: 'Allergies', kind: 'text' }]
	] as const;
	const partIds = await Promise.all(
		parts.map(async ([kind, fields]) => {
			const response = await request('POST', event + '/' + kind, cookie, fields);
			expect(response.status).toBe(200);
			return (await response.json()).id as string;
		})
	);
	const household = await seedHousehold(branchId);
	const person = household.people[0].id;
	const assigned = await makeService(branchId, {
		startsAt: new Date(Date.now() + 60_000),
		endsAt: new Date(Date.now() + 120_000),
		speakerPersonId: personId,
		visitingSpeakerName: null
	});
	await db
		.update(roleAssignments)
		.set({ role: 'usher' })
		.where(eq(roleAssignments.personId, personId));
	const branch = 'branches/' + branchId;
	const photo = 'people/' + person + '/photo';
	const paths = [
		'people',
		'people/' + person,
		'people/' + person + '/history',
		'registrations',
		'login-requests',
		'staff',
		'speakers',
		'me/services',
		'services/' + assigned.id + '/sermon',
		'branches',
		branch + '/registration-link',
		branch + '/services?from=2026-12-10&to=2026-12-11',
		branch + '/service-templates',
		branch + '/announcements',
		'settings?branchId=' + branchId,
		'payment-accounts',
		'ushers?branchId=' + branchId
	];
	await expectDenied('events', await request('GET', 'events?branchId=' + branchId, cookie));
	await expectDenied(
		'events',
		await request('POST', 'events', cookie, { ...eventFields, branchId })
	);
	await expectDenied(event, await request('GET', event, cookie));
	await expectDenied(event, await request('PATCH', event, cookie, { title: 'Changed' }));
	await expectDenied(event, await request('DELETE', event, cookie));
	await expectDenied(event, await request('POST', event + '/publish', cookie));
	await expectDenied(event, await request('POST', event + '/unpublish', cookie));
	for (const [index, [kind, fields]] of parts.entries()) {
		const collection = event + '/' + kind;
		const id = partIds[index];
		const part = 'event-parts/' + kind + '/' + id;
		await expectDenied(collection, await request('POST', collection, cookie, fields));
		await expectDenied(part, await request('PATCH', part, cookie, fields));
		await expectDenied(part, await request('DELETE', part, cookie));
		if (kind !== 'sessions') {
			await expectDenied(
				collection,
				await request('PUT', collection + '/reorder', cookie, { ids: [id] })
			);
		}
	}
	for (const path of paths) await expectDenied(path, await request('GET', path, cookie));
	await expectDenied(
		'sermon',
		await request('PATCH', 'services/' + assigned.id + '/sermon', cookie, {
			updatedAt: assigned.updatedAt.toISOString(),
			summary: 'A changed sermon.'
		})
	);
	await expectDenied(photo, await request('DELETE', photo, cookie));
	await expectDenied('households', await request('DELETE', 'households/' + household.id, cookie));
	const form = new FormData();
	form.set('photo', new File(['photo'], 'photo.png', { type: 'image/png' }));
	const cover = event + '/cover';
	await expectDenied(cover, await request('GET', cover, cookie));
	await expectDenied(cover, await request('DELETE', cover, cookie));
	await expectDenied(
		cover,
		await (
			await withTestApp()
		).handle(
			new Request('http://localhost/api/' + cover, {
				method: 'PUT',
				headers: { cookie },
				body: form
			})
		)
	);
	await expectDenied(
		photo,
		await (
			await withTestApp()
		).handle(
			new Request('http://localhost/api/' + photo, {
				method: 'PUT',
				headers: { cookie },
				body: form
			})
		)
	);
});

async function expectDenied(path: string, response: Response) {
	expect([403, 404], path).toContain(response.status);
	expect(await response.json(), path).toEqual({ code: expect.any(String) });
}

test('an usher alone has no access to another Booker’s payment or staff payment routes', async () => {
	const f = await pendingBooking();
	const cookie = await usherCookie(f.admin.branchId);
	const booking = 'bookings/' + f.id;
	for (const [path, body] of [
		[booking + '/pay', undefined],
		['public/' + booking + '/pay', undefined],
		[booking + '/adjust', { amount: 0, reason: 'Change' }],
		[booking + '/refunded', { amount: 1, note: 'Refund sent' }],
		[booking + '/payments', { method: 'cash', amount: 1 }]
	] as const)
		await expectDenied(path, await request('POST', path, cookie, body));
	const notify = 'payments/midtrans/notify';
	await expectDenied(
		notify,
		await request('POST', notify, cookie, {
			order_id: f.id,
			status_code: '200',
			gross_amount: '1.00',
			signature_key: '0'.repeat(128)
		})
	);
});
