import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, roleAssignments } from '../../db/schema';
import { resetDb, withTestApp } from '../../db/test-setup';
import { fields, nik, request, seedHousehold, signIn } from '../person/test-fixtures';
import { eventFields, makeEvent, sessionFields } from '../event/setup/test-fixtures';
import { oneOff } from '../schedule/test-fixtures';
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
		parts.map(async ([kind, body]) => {
			const response = await request('POST', event + '/' + kind, cookie, body);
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
	const cover = event + '/cover';
	const update = { updatedAt: new Date().toISOString() };
	const service = 'services/' + assigned.id;
	const none = crypto.randomUUID();
	const reads = [
		'people',
		'people/' + person,
		'people/' + person + '/history',
		'registrations',
		'registrations/' + none,
		'login-requests',
		'staff',
		'speakers',
		'me/services',
		service + '/sermon',
		service + '/attendance',
		'branches',
		branch + '/registration-link',
		branch + '/services?from=2026-12-10&to=2026-12-11',
		branch + '/service-templates',
		branch + '/announcements',
		'settings?branchId=' + branchId,
		'payment-accounts',
		'ushers?branchId=' + branchId,
		'events?branchId=' + branchId,
		event,
		event + '/bookings',
		cover
	];
	const template = {
		name: 'Worship',
		weekday: 0,
		startTime: '08:00',
		durationMinutes: 90,
		language: 'en'
	};
	const notice = { title: 'A', body: 'B', showFrom: '2027-01-01', showUntil: '2027-01-02' };
	const role = { personId: person, email: 'a@x.id', role: 'usher', branchId };
	const place = {
		code: 'NEW',
		name: 'New',
		addressLine: 'Main Street',
		city: 'Jakarta',
		timezone: 'Asia/Jakarta'
	};
	const writes: [string, string, unknown?][] = [
		['POST', 'events', { ...eventFields, branchId }],
		['PATCH', event, { title: 'Changed' }],
		['DELETE', event],
		['POST', event + '/publish'],
		['POST', event + '/unpublish'],
		['DELETE', cover],
		...parts.flatMap(([kind, body], index): [string, string, unknown?][] => [
			['POST', event + '/' + kind, body],
			['PATCH', 'event-parts/' + kind + '/' + partIds[index], body],
			['DELETE', 'event-parts/' + kind + '/' + partIds[index]]
		]),
		...parts
			.slice(1)
			.map(([kind], index): [string, string, unknown] => [
				'PUT',
				event + '/' + kind + '/reorder',
				{ ids: [partIds[index + 1]] }
			]),
		['PATCH', service + '/sermon', { ...update, summary: 'A changed sermon.' }],
		['POST', branch + '/services', oneOff],
		['POST', branch + '/services/publish', { ids: [assigned.id] }],
		['PATCH', service, { ...update, name: 'Changed' }],
		['DELETE', service],
		['POST', service + '/attendance', { personIds: [person] }],
		['DELETE', service + '/attendance', { personId: person }],
		['PUT', service + '/expected-walk-ins', { count: 1 }],
		['POST', branch + '/service-templates', template],
		['PATCH', 'service-templates/' + none, template],
		['DELETE', 'service-templates/' + none],
		['POST', branch + '/announcements', notice],
		['PATCH', 'announcements/' + none, { ...update, title: 'Changed' }],
		['DELETE', 'announcements/' + none],
		['POST', branch + '/registration-link'],
		['POST', 'registrations/' + none + '/approve', { householdId: null }],
		['POST', 'registrations/' + none + '/decline', { reason: 'No' }],
		['POST', 'login-requests/' + none + '/approve'],
		['POST', 'login-requests/' + none + '/decline', { reason: 'No' }],
		['PATCH', 'people/' + person, { ...update, nickname: 'Changed' }],
		['DELETE', 'people/' + person],
		[
			'POST',
			'households',
			{ branchId, people: [{ ...fields, ...nik(), householdRelation: 'head' }] }
		],
		['POST', 'households/' + household.id + '/people', { ...fields, ...nik() }],
		['DELETE', 'households/' + household.id],
		['PUT', 'settings/events.holdMinutes', { branchId, value: 20 }],
		['DELETE', 'settings/events.holdMinutes?branchId=' + branchId],
		[
			'PUT',
			'payment-accounts',
			{ branchId, isProduction: false, clientKey: 'client', serverKey: 'server-key' }
		],
		['DELETE', 'payment-accounts?branchId=' + branchId],
		['POST', 'staff', role],
		['DELETE', 'staff/roles/' + none],
		['POST', 'branches', place],
		['PATCH', branch, { ...place, ...update }]
	];
	const before = await db.$count(auditLogs);
	for (const path of reads) await expectDenied(path, await request('GET', path, cookie));
	for (const [method, path, body] of writes)
		await expectDenied(method + ' ' + path, await request(method, path, cookie, body));
	// The photo route is open to members, so a stranger is simply not found.
	await expectDenied('DELETE ' + photo, await request('DELETE', photo, cookie), 404);
	const form = new FormData();
	form.set('photo', new File(['photo'], 'photo.png', { type: 'image/png' }));
	const app = await withTestApp();
	for (const [path, status] of [
		[cover, 403],
		[photo, 404]
	] as const) {
		const upload = { method: 'PUT', headers: { cookie }, body: form };
		const response = await app.handle(new Request('http://localhost/api/' + path, upload));
		await expectDenied('PUT ' + path, response, status);
	}
	expect(await db.$count(auditLogs)).toBe(before);
});

async function expectDenied(path: string, response: Response, status = 403) {
	expect([path, response.status]).toEqual([path, status]);
	expect(await response.json(), path).toEqual({ code: expect.any(String) });
}

test('an usher alone has no access to another Booker’s payment or staff payment routes', async () => {
	const f = await pendingBooking();
	const cookie = await usherCookie(f.admin.branchId);
	const booking = 'bookings/' + f.id;
	for (const [path, status, body] of [
		[booking + '/pay', 404, undefined],
		['public/' + booking + '/pay', 404, undefined],
		[booking + '/adjust', 403, { amount: 0, reason: 'Change' }],
		[booking + '/refunded', 403, { amount: 1, note: 'Refund sent' }],
		[booking + '/payments', 403, { method: 'cash', amount: 1 }]
	] as const)
		await expectDenied(path, await request('POST', path, cookie, body), status);
	const notify = 'payments/midtrans/notify';
	await expectDenied(
		notify,
		await request('POST', notify, cookie, {
			order_id: f.id,
			status_code: '200',
			gross_amount: '1.00',
			signature_key: '0'.repeat(128)
		}),
		404
	);
});
