import { beforeEach, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { roleAssignments } from '../../db/schema';
import { resetDb, withTestApp } from '../../db/test-setup';
import { request, seedHousehold, signIn } from '../person/test-fixtures';
import { makeService } from './test-fixtures';

beforeEach(resetDb);

test('an usher-only session cannot use staff routes or write another household photo', async () => {
	const { branchId, personId, cookie } = await signIn();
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
