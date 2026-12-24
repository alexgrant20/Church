import { beforeEach, expect, spyOn, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { accounts, notifications, roleAssignments } from '../../../db/schema';
import { resetDb } from '../../../db/test-setup';
import { seedHousehold } from '../../person/test-fixtures';
import * as services from '../service/repository';
import { makeService, oneOff, scheduleSetup, scheduleStaff } from '../test-fixtures';
import * as speakers from './repository';

beforeEach(resetDb);
const sql = db.$client;

test('a second exclusion race returns the winning service as a speaker clash', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const { person } = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const clash = {
		branchName: 'East',
		serviceName: 'Winning Worship',
		startsAt: '2027-02-07T01:00:00.000Z',
		endsAt: '2027-02-07T03:00:00.000Z',
		timezone: 'Asia/Jakarta'
	};
	using findClash = spyOn(speakers, 'findClash')
		.mockResolvedValueOnce(undefined)
		.mockResolvedValueOnce(undefined)
		.mockResolvedValueOnce(undefined)
		.mockResolvedValueOnce(clash);
	using insert = spyOn(services, 'insertService').mockRejectedValue(
		new Error('Exclusion violation', {
			cause: { code: '23P01', constraint_name: 'services_speaker_no_overlap' }
		})
	);
	const response = await host('POST', 'branches/' + hostBranchId + '/services', {
		...oneOff,
		speakerPersonId: person.id
	});
	expect(insert).toHaveBeenCalledTimes(2);
	expect(response.status).toBe(409);
	expect(findClash).toHaveBeenCalledTimes(4);
	expect(await response.json()).toEqual({ code: 'error_speaker_busy', clash });
});

test('speaker search finds cross-branch staff and excludes members and usher-only actors', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const { person } = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const {
		people: [member]
	} = await seedHousehold(hostBranchId, [{ fullName: 'Jordan Member' }]);
	const {
		people: [usher]
	} = await seedHousehold(hostBranchId, [{ fullName: 'Jordan Usher' }]);
	await db
		.insert(roleAssignments)
		.values({ personId: usher.id, role: 'usher', branchId: hostBranchId });
	const response = await host('GET', 'speakers?q=ordan');
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		nextCursor: null,
		items: [
			{
				personId: person.id,
				fullName: 'Jordan Pastor',
				roles: [{ role: 'pastor', branchName: 'East' }]
			}
		]
	});
	for (const speakerPersonId of [member.id, usher.id]) {
		const invalid = await host('POST', 'branches/' + hostBranchId + '/services', {
			...oneOff,
			speakerPersonId
		});
		expect(invalid.status).toBe(400);
		expect(await invalid.json()).toMatchObject({ fields: { speakerPersonId: 'error_invalid' } });
	}
});

test('clashes name the other branch while back-to-back services are allowed', async () => {
	const { host, hostBranchId, guest, guestBranchId } = await scheduleSetup();
	const { person } = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	await makeService(guest, guestBranchId, { speakerPersonId: person.id });
	const path = 'branches/' + hostBranchId + '/services';
	const response = await host('POST', path, { ...oneOff, speakerPersonId: person.id });
	expect(response.status).toBe(409);
	expect(await response.json()).toEqual({
		code: 'error_speaker_busy',
		clash: {
			branchName: 'East',
			serviceName: 'Worship',
			startsAt: '2027-02-07T01:00:00.000Z',
			endsAt: '2027-02-07T03:00:00.000Z',
			timezone: 'Asia/Jakarta'
		}
	});
	expect(
		(
			await host('POST', path, {
				...oneOff,
				startTime: '10:00',
				endTime: '12:00',
				speakerPersonId: person.id
			})
		).status
	).toBe(200);
});

test('exactly one concurrent cross-branch booking succeeds', async () => {
	const { host, hostBranchId, guest, guestBranchId } = await scheduleSetup();
	const { person } = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const left = await makeService(host, hostBranchId, { name: 'Host Worship' });
	const right = await makeService(guest, guestBranchId, { name: 'Guest Worship' });
	const responses = await Promise.all([
		host('PATCH', 'services/' + left.id, { updatedAt: left.updatedAt, speakerPersonId: person.id }),
		guest('PATCH', 'services/' + right.id, {
			updatedAt: right.updatedAt,
			speakerPersonId: person.id
		})
	]);
	expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
	expect(await responses.find((response) => response.status === 409)!.json()).toMatchObject({
		code: 'error_speaker_busy',
		clash: { serviceName: responses[0].ok ? 'Host Worship' : 'Guest Worship' }
	});
});

test('publishing 13 weeks sends one six-service email and counts skipped drafts', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const pastor = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const ids: string[] = [];
	for (let week = 0; week < 13; week++) {
		const date = new Date(Date.parse(oneOff.date) + week * 7 * 86_400_000)
			.toISOString()
			.slice(0, 10);
		const service = await makeService(host, hostBranchId, {
			date,
			location: 'Auditorium',
			speakerPersonId: week < 6 ? pastor.person.id : null
		});
		ids.push(service.id);
	}
	expect(await outbox()).toHaveLength(0);
	const result = await host('POST', 'branches/' + hostBranchId + '/services/publish', { ids });
	expect(result.status).toBe(200);
	expect(await result.json()).toEqual({ published: 6, skipped: 7 });
	const messages = await outbox();
	expect(messages).toHaveLength(1);
	expect(messages[0]).toMatchObject({
		to_email: pastor.email,
		subject: 'Anda dijadwalkan berkhotbah'
	});
	expect(await stored()).toEqual([
		{
			personId: pastor.person.id,
			kind: 'preaching_scheduled',
			data: {
				serviceId: ids[0],
				count: 6,
				startsAt: '2027-02-07T01:00:00.000Z',
				service: 'Worship',
				branch: 'Central',
				timezone: 'Asia/Jakarta'
			}
		}
	]);
	expect(messages[0].body.split('\n')).toHaveLength(6);
	expect(messages[0].body.split('\n')[0]).toBe(
		'Min, 7 Feb 2027, 08:00 · Worship · Central · Auditorium'
	);
	expect(await sql`select id from audit_logs where action = 'service.published'`).toHaveLength(6);
});

test('published moves, replacements and removals notify staff while draft moves do not', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const pastor = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const replacement = await scheduleStaff(guestBranchId, 'Riley Pastor', 'pastor');
	await db
		.update(accounts)
		.set({ locale: 'en' })
		.where(eq(accounts.personId, replacement.person.id));
	const draft = await makeService(host, hostBranchId, { speakerPersonId: pastor.person.id });
	const path = 'services/' + draft.id;
	const move = { startTime: '09:00', endTime: '11:00', updatedAt: draft.updatedAt };
	const moved = await host('PATCH', path, move);
	expect(moved.status).toBe(200);
	expect(await outbox()).toHaveLength(0);
	const publish = await host('POST', 'branches/' + hostBranchId + '/services/publish', {
		ids: [draft.id]
	});
	expect(publish.status).toBe(200);
	const [published] = await sql`select updated_at from services where id = ${draft.id}`;
	const changed = await host('PATCH', path, {
		startTime: '10:00',
		endTime: '12:00',
		updatedAt: new Date(published.updated_at).toISOString()
	});
	expect(changed.status).toBe(200);
	expect((await outbox()).at(-1)).toEqual({
		to_email: pastor.email,
		subject: 'Jadwal khotbah berubah',
		body: 'Sebelumnya: Min, 7 Feb 2027, 09:00 · Worship · Central\nSekarang: Min, 7 Feb 2027, 10:00 · Worship · Central'
	});
	expect((await stored()).at(-1)).toEqual({
		personId: pastor.person.id,
		kind: 'preaching_changed',
		data: {
			serviceId: draft.id,
			before: { startsAt: '2027-02-07T02:00:00.000Z', endsAt: '2027-02-07T04:00:00.000Z' },
			after: { startsAt: '2027-02-07T03:00:00.000Z', endsAt: '2027-02-07T05:00:00.000Z' },
			branch: 'Central',
			timezone: 'Asia/Jakarta'
		}
	});
	const replaced = await host('PATCH', path, {
		updatedAt: (await changed.json()).updatedAt,
		speakerPersonId: replacement.person.id
	});
	expect(replaced.status).toBe(200);
	expect((await outbox()).slice(-2)).toEqual([
		expect.objectContaining({
			to_email: pastor.email,
			subject: 'Anda tidak lagi dijadwalkan berkhotbah'
		}),
		expect.objectContaining({ to_email: replacement.email, subject: 'You are scheduled to preach' })
	]);
	expect((await host('DELETE', path)).status).toBe(200);
	expect((await outbox()).at(-1)).toMatchObject({
		to_email: replacement.email,
		subject: 'You are no longer scheduled to preach'
	});
	expect((await stored()).map(({ personId, kind }) => [personId, kind])).toEqual([
		[pastor.person.id, 'preaching_scheduled'],
		[pastor.person.id, 'preaching_changed'],
		[pastor.person.id, 'preaching_removed'],
		[replacement.person.id, 'preaching_scheduled'],
		[replacement.person.id, 'preaching_removed']
	]);
});

test('publishing a visiting speaker sends no mail', async () => {
	const { host, hostBranchId } = await scheduleSetup();
	const visiting = await makeService(host, hostBranchId, { visitingSpeakerName: 'Guest' });
	const response = await host('POST', 'branches/' + hostBranchId + '/services/publish', {
		ids: [visiting.id]
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ published: 1, skipped: 0 });
	expect(await outbox()).toHaveLength(0);
	expect(await stored()).toHaveLength(0);
});

test('a service that only ends later shows both ranges in its email', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const pastor = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const draft = await makeService(host, hostBranchId, { speakerPersonId: pastor.person.id });
	await host('POST', 'branches/' + hostBranchId + '/services/publish', { ids: [draft.id] });
	const [{ updated_at }] = await sql`select updated_at from services where id = ${draft.id}`;
	const response = await host('PATCH', 'services/' + draft.id, {
		startTime: '08:00',
		endTime: '10:30',
		updatedAt: new Date(updated_at).toISOString()
	});
	expect(response.status).toBe(200);
	expect((await outbox()).at(-1)!.body).toBe(
		'Sebelumnya: Min, 7 Feb 2027, 08:00–10:00 · Worship · Central\nSekarang: Min, 7 Feb 2027, 08:00–10:30 · Worship · Central'
	);
});

function outbox() {
	return sql`select to_email, subject, body from email_outbox order by id`;
}

const { personId, kind, data } = notifications;
const stored = () =>
	db.select({ personId, kind, data }).from(notifications).orderBy(notifications.id);

test('speaker search pages a stable match set across branches', async () => {
	const { host, hostBranchId, guestBranchId } = await scheduleSetup();
	const first = await scheduleStaff(guestBranchId, 'Jordan Pastor', 'pastor');
	const second = await scheduleStaff(hostBranchId, 'Jordan Admin', 'branch_admin');
	const path = 'speakers?q=Jordan&limit=1';
	const page = await (await host('GET', path)).json();
	expect(page).toMatchObject({
		items: [{ personId: first.person.id }],
		nextCursor: first.person.id
	});
	const next = await (await host('GET', path + '&cursor=' + page.nextCursor)).json();
	expect(next).toMatchObject({ items: [{ personId: second.person.id }], nextCursor: null });
});
