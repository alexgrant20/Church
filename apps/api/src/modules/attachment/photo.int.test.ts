import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../../config';
import { db } from '../../db/client';
import { resetDb } from '../../db/test-setup';
import { createSession } from '../auth/session/session';
import { seedFamily } from '../member/test-fixtures';
import { daysAgo, otherBranch, request, seedHousehold, signIn } from '../person/test-fixtures';
import { makeService, scheduleStaff } from '../schedule/test-fixtures';
import * as scope from '../scope/scope';
import * as repository from './repository';
import { getPhoto, setPhoto } from './service';
import { sessionCookie, upload } from './test-fixtures';

let initialFiles: string[];
beforeEach(async () => {
	await resetDb();
	await fs.mkdir(config.UPLOAD_DIR, { recursive: true });
	initialFiles = await fs.readdir(config.UPLOAD_DIR);
});
afterEach(async () => {
	const files = await fs.readdir(config.UPLOAD_DIR);
	await Promise.all(
		files
			.filter((file) => !initialFiles.includes(file))
			.map((file) => fs.unlink(join(config.UPLOAD_DIR, file)))
	);
});

test('a member uploads and replaces their photo, retaining old files and auditing changes', async () => {
	const admin = await signIn();
	const {
		byName: { Parent, Spouse }
	} = await seedFamily(admin.branchId);
	const cookie = await sessionCookie(Parent.id);
	expect((await upload(Spouse.id, admin.cookie)).status).toBe(200);
	const photoUrl = '/api/people/' + Parent.id + '/photo?size=thumb';
	const response = await upload(Parent.id, cookie);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({ photoUrl });
	const [previous] =
		await db.$client`select id, file_key, thumb_key from attachments where owner_id = ${Parent.id}`;
	expect(await Bun.file(join(config.UPLOAD_DIR, previous.file_key + '.webp')).exists()).toBe(true);
	expect(await Bun.file(join(config.UPLOAD_DIR, previous.thumb_key + '.webp')).exists()).toBe(true);
	const [audit] =
		await db.$client`select diff from audit_logs where entity_id = ${Parent.id} and action = 'person.photo_set'`;
	expect(audit.diff).toEqual({ photo: { changed: true } });
	const staffDetail = await request('GET', 'people/' + Parent.id, admin.cookie);
	expect(await staffDetail.json()).toMatchObject({ photoUrl });
	const household = await request('GET', 'me/household', cookie);
	expect((await household.json()).people).toContainEqual(
		expect.objectContaining({ id: Parent.id, photoUrl })
	);

	expect((await upload(Parent.id, cookie)).status).toBe(200);
	const rows =
		await db.$client`select id, deleted_at from attachments where owner_id = ${Parent.id}`;
	expect(rows.find((row) => row.id === previous.id)?.deleted_at).not.toBeNull();
	expect(rows.filter((row) => row.deleted_at === null)).toHaveLength(1);
	expect(await Bun.file(join(config.UPLOAD_DIR, previous.file_key + '.webp')).exists()).toBe(true);

	const path = 'people/' + Parent.id + '/photo';
	expect((await request('DELETE', path, cookie)).status).toBe(200);
	expect(
		await db.$client`select id from attachments where owner_id = ${Parent.id} and deleted_at is null`
	).toHaveLength(0);
	expect((await request('GET', path, cookie)).status).toBe(404);
	expect(
		await db.$client`select id from audit_logs where entity_id = ${Parent.id} and action = 'person.photo_removed'`
	).toHaveLength(1);
	expect((await request('GET', 'people/' + Spouse.id + '/photo', cookie)).status).toBe(200);
});

test('only self, an adult for a child in the household, or an in-scope admin can upload', async () => {
	const { branchId, cookie: adminCookie } = await signIn();
	const {
		people: [parent, child, adult]
	} = await seedHousehold(branchId, [
		{ birthDate: daysAgo(40 * 366) },
		{ birthDate: daysAgo(10 * 366) },
		{ birthDate: daysAgo(20 * 366) }
	]);
	const cookie = await sessionCookie(parent.id);
	expect((await upload(child.id, cookie)).status).toBe(200);
	expect((await upload(adult.id, cookie)).status).toBe(404);
	expect((await upload(adult.id, adminCookie)).status).toBe(200);
	const other = await scheduleStaff(await otherBranch(), 'Other Admin', 'branch_admin');
	const otherRoleCookie = await db.transaction(async (tx) => {
		return 'grii_session=' + (await createSession(tx, other.person.id));
	});
	expect((await upload(child.id, otherRoleCookie)).status).toBe(404);
});

test('removal during upload leaves no new file or attachment row', async () => {
	const { branchId, cookie } = await signIn();
	const {
		people: [person]
	} = await seedHousehold(branchId);
	const original = fs.rename;
	using rename = spyOn(fs, 'rename').mockImplementationOnce(async (from, to) => {
		await original(from, to);
		await db.$client`update people set deleted_at = now() where id = ${person.id}`;
	});
	const response = await upload(person.id, cookie);
	expect(response.status).toBe(404);
	expect(rename).toHaveBeenCalledTimes(2);
	expect(await fs.readdir(config.UPLOAD_DIR)).toEqual(initialFiles);
	expect(await db.$client`select id from attachments where owner_id = ${person.id}`).toHaveLength(
		0
	);
});

test('a failed replacement insert rolls back the soft delete and unlinks the new files', async () => {
	const { actor, personId, cookie } = await signIn();
	expect((await upload(personId, cookie)).status).toBe(200);
	const files = await fs.readdir(config.UPLOAD_DIR);
	const [previous] = await db.$client`select id from attachments where owner_id = ${personId}`;
	using insert = spyOn(repository, 'insertPhoto').mockRejectedValueOnce(new Error('Insert failed'));
	const fixture = Bun.file(import.meta.dir + '/fixtures/gps-orientation.jpg');
	await expect(
		setPhoto(actor, personId, new Uint8Array(await fixture.arrayBuffer()))
	).rejects.toThrow('Insert failed');
	expect(insert).toHaveBeenCalledTimes(1);
	expect(await fs.readdir(config.UPLOAD_DIR)).toEqual(files);
	const [current] =
		await db.$client`select id, deleted_at from attachments where owner_id = ${personId}`;
	expect(current).toMatchObject({ id: previous.id, deleted_at: null });
	expect(
		await db.$client`
		select id from audit_logs where entity_id = ${personId} and action = 'person.photo_set'
	`
	).toHaveLength(1);
});

test('private photos are visible to self, their live household, and branch staff', async () => {
	const { branchId, cookie: adminCookie } = await signIn();
	const {
		byName: { Parent, Child, Teen }
	} = await seedFamily(branchId);
	const parentCookie = await sessionCookie(Parent.id);
	const childCookie = await sessionCookie(Child.id);
	const teenCookie = await sessionCookie(Teen.id);
	const {
		people: [outsider]
	} = await seedHousehold(branchId);
	const outsiderCookie = await sessionCookie(outsider.id);
	const east = await otherBranch();
	const serving = await scheduleStaff(branchId, 'Serving Pastor', 'pastor', east);
	const external = await scheduleStaff(east, 'External Pastor', 'pastor', branchId);

	expect((await upload(Child.id, parentCookie)).status).toBe(200);
	const path = 'people/' + Child.id + '/photo?size=full';
	const own = await request('GET', path, childCookie);
	expect(own.status).toBe(200);
	expect(own.headers.get('content-type')).toBe('image/webp');
	expect(own.headers.get('x-content-type-options')).toBe('nosniff');
	expect(own.headers.get('cache-control')).toBe('private, no-cache');
	expect(own.headers.get('etag')).toMatch(/^"[\da-f-]{36}"$/);
	expect((await request('GET', path, parentCookie)).status).toBe(200);
	expect((await request('GET', path, teenCookie)).status).toBe(200);
	expect((await request('GET', path, adminCookie)).status).toBe(200);
	expect((await request('GET', path, outsiderCookie)).status).toBe(404);
	expect((await serving.send('GET', path)).status).toBe(200);
	expect((await external.send('GET', path)).status).toBe(404);
	expect((await request('GET', path)).status).toBe(401);
});

test('private photo reads resolve branch scope once', async () => {
	const { actor, personId, cookie } = await signIn();
	expect((await upload(personId, cookie)).status).toBe(200);
	using readable = spyOn(scope, 'getReadableBranchIds');
	await getPhoto(actor, personId, 'thumb');
	expect(readable).toHaveBeenCalledTimes(1);
});

test('public speaker photos use service IDs and require a live published service', async () => {
	const { branchId, cookie } = await signIn();
	const pastor = await scheduleStaff(branchId, 'Public Pastor', 'pastor');
	const send = (method: string, path: string, body?: unknown) =>
		request(method, path, cookie, body);
	const service = await makeService(send, branchId, { speakerPersonId: pastor.person.id });
	expect((await upload(pastor.person.id, cookie)).status).toBe(200);
	const publicPhoto = 'public/services/' + service.id + '/speaker-photo?size=thumb';
	expect((await request('GET', publicPhoto)).status).toBe(404);

	await db.$client`update services set status = 'published' where id = ${service.id}`;
	const response = await request('GET', publicPhoto);
	expect(response.status).toBe(200);
	expect(response.headers.get('cache-control')).toBe('public, max-age=3600');
	expect(response.headers.get('content-type')).toBe('image/webp');
	expect(response.headers.get('x-content-type-options')).toBe('nosniff');
	const [attachment] =
		await db.$client`select id from attachments where owner_id = ${pastor.person.id}`;
	expect(response.headers.get('etag')).toBe('"' + attachment.id + '"');
	const serviceResponse = await request('GET', 'public/services/' + service.id);
	const payload = await serviceResponse.json();
	expect(JSON.stringify(payload)).not.toContain(pastor.person.id);
	expect(payload).toMatchObject({
		speaker: {
			name: pastor.person.fullName,
			visiting: false,
			photoUrl: '/api/' + publicPhoto
		}
	});
	const full = await request('GET', publicPhoto.replace('thumb', 'full'));
	expect(full.status).toBe(200);
	expect((await full.arrayBuffer()).byteLength).toBeGreaterThan(
		(await response.arrayBuffer()).byteLength
	);
	const draft = await makeService(send, branchId, {
		date: '2027-02-14',
		speakerPersonId: pastor.person.id
	});
	expect((await request('GET', 'public/services/' + draft.id + '/speaker-photo')).status).toBe(404);
	expect((await request('GET', 'public/speakers/' + pastor.person.id + '/photo')).status).toBe(404);

	await db.$client`update people set birth_date = ${daysAgo(16 * 365)} where id = ${pastor.person.id}`;
	expect((await request('GET', publicPhoto)).status).toBe(404);
	expect(await (await request('GET', 'public/services/' + service.id)).json()).toMatchObject({
		speaker: { photoUrl: null }
	});
	await db.$client`update people set birth_date = ${pastor.person.birthDate} where id = ${pastor.person.id}`;

	await db.$client`update attachments set deleted_at = now() where id = ${attachment.id}`;
	expect((await request('GET', publicPhoto)).status).toBe(404);
	await db.$client`update attachments set deleted_at = null where id = ${attachment.id}`;

	await db.$client`update role_assignments set deleted_at = now() where person_id = ${pastor.person.id}`;
	expect((await request('GET', publicPhoto)).status).toBe(404);
	await db.$client`update role_assignments set deleted_at = null where person_id = ${pastor.person.id}`;

	await db.$client`update services set deleted_at = now() where id = ${service.id}`;
	expect((await request('GET', publicPhoto)).status).toBe(404);
});

test('grid returns a photo URL only for speakers whose photos the admin can read', async () => {
	const { branchId, cookie } = await signIn();
	const east = await otherBranch();
	const pastor = await scheduleStaff(east, 'Grid Pastor', 'pastor');
	const token = await db.transaction((tx) => createSession(tx, pastor.person.id));
	expect((await upload(pastor.person.id, 'grii_session=' + token)).status).toBe(200);
	const send = (method: string, path: string, body?: unknown) =>
		request(method, path, cookie, body);
	const service = await makeService(send, branchId, {
		speakerPersonId: pastor.person.id,
		jointBranchIds: [east]
	});
	const range = '/services?from=2027-02-01&to=2027-02-28';
	const westGrid = 'branches/' + branchId + range;
	const eastGrid = 'branches/' + east + range;
	const eastAdmin = await scheduleStaff(east, 'Grid Admin', 'branch_admin');
	expect(await (await send('GET', westGrid)).json()).toMatchObject({
		items: [{ id: service.id, speaker: { photoUrl: null } }]
	});
	expect(await (await eastAdmin.send('GET', eastGrid)).json()).toMatchObject({
		items: [
			{
				id: service.id,
				speaker: { photoUrl: '/api/people/' + pastor.person.id + '/photo?size=thumb' }
			}
		]
	});
});
