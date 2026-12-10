import { afterEach, beforeEach, expect, test } from 'bun:test';
import sharp from 'sharp';
import { db } from '../../db/client';
import { resetDb, withTestApp } from '../../db/test-setup';
import { makeEvent, sessionFields } from '../event/setup/test-fixtures';
import { otherBranch, request, signIn } from '../person/test-fixtures';
import { scheduleStaff } from '../schedule/test-fixtures';
import { removePhotoFiles } from './store';

beforeEach(resetDb);
afterEach(async () => {
	const covers = await db.$client<{ file_key: string; thumb_key: string }[]>`
		select file_key, thumb_key from attachments where owner_type = 'event_cover'
	`;
	await Promise.all(covers.map(({ file_key, thumb_key }) => removePhotoFiles(file_key, thumb_key)));
});

const fixture = () => Bun.file(import.meta.dir + '/fixtures/gps-orientation.jpg');
const day = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * day).toISOString();

async function setup() {
	const { branchId, cookie } = await signIn();
	const id = await makeEvent(cookie, branchId, {
		bookingOpensAt: inDays(-1),
		bookingClosesAt: inDays(1)
	});
	return {
		id,
		cookie,
		path: 'events/' + id + '/cover',
		publicPath: 'public/events/' + id + '/cover'
	};
}

async function upload(path: string, cookie: string, file: Blob) {
	const body = new FormData();
	body.set('photo', file, 'cover.png');
	return (await withTestApp()).handle(
		new Request('http://localhost/api/' + path, {
			method: 'PUT',
			headers: { cookie },
			body
		})
	);
}

async function panorama() {
	const width = 4000;
	const height = 1000;
	const stripe = Buffer.alloc(width * 3);
	stripe.fill(Buffer.from([230, 0, 0]), 0, 3000);
	stripe.fill(Buffer.from([0, 210, 0]), 3000, 9000);
	stripe.fill(Buffer.from([0, 0, 230]), 9000);
	const raw = Buffer.concat(Array<Buffer>(height).fill(stripe));
	return sharp(raw, { raw: { width, height, channels: 3 } })
		.png()
		.toBuffer();
}

test('stores a center-cropped panorama at both WebP sizes', async () => {
	const { id, cookie, path } = await setup();
	const png = await panorama();
	expect(
		(await upload(path, cookie, new Blob([new Uint8Array(png)], { type: 'image/png' }))).status
	).toBe(200);
	for (const [size, width, height] of [
		['full', 1200, 675],
		['thumb', 400, 225]
	] as const) {
		const response = await request('GET', path + '?size=' + size, cookie);
		expect(response.status).toBe(200);
		const image = sharp(await response.arrayBuffer());
		expect(await image.metadata()).toMatchObject({ width, height, format: 'webp' });
		const row = await image
			.extract({ left: 0, top: Math.floor(height / 2), width, height: 1 })
			.raw()
			.toBuffer();
		for (const x of [0, width - 1]) {
			expect(row[x * 3 + 1]).toBeGreaterThan(180);
			expect(row[x * 3]).toBeLessThan(25);
			expect(row[x * 3 + 2]).toBeLessThan(25);
		}
	}
	const [stored] =
		await db.$client`select width, height, mime from attachments where owner_type = 'event_cover' and owner_id = ${id}`;
	expect(stored).toMatchObject({ width: 1200, height: 675, mime: 'image/webp' });
});

test('cover upload rejects non-images and strips EXIF metadata from JPEGs', async () => {
	const { cookie, path } = await setup();
	const invalid = await upload(path, cookie, new Blob(['text'], { type: 'image/png' }));
	expect(invalid.status).toBe(400);
	expect(await invalid.json()).toMatchObject({ fields: { photo: 'error_photo_type' } });
	expect((await sharp(await fixture().arrayBuffer()).metadata()).exif).toBeDefined();
	expect((await upload(path, cookie, fixture())).status).toBe(200);
	const response = await request('GET', path + '?size=full', cookie);
	expect(response.status).toBe(200);
	expect((await sharp(await response.arrayBuffer()).metadata()).exif).toBeUndefined();
});

test('draft covers are staff-only and public covers have a 30-second cache', async () => {
	const { id, cookie, path, publicPath } = await setup();
	expect((await upload(path, cookie, fixture())).status).toBe(200);
	expect((await request('GET', path, cookie)).status).toBe(200);
	expect((await request('GET', publicPath)).status).toBe(404);
	const event = 'events/' + id;
	const staffView = await (await request('GET', event, cookie)).json();
	expect(staffView.coverUrl).toBe('/api/' + path + '?size=thumb');
	const session = { ...sessionFields, startsAt: inDays(2), endsAt: inDays(3) };
	expect((await request('POST', event + '/sessions', cookie, session)).status).toBe(200);
	expect(
		(await request('POST', event + '/ticket-types', cookie, { name: 'General', price: 0 })).status
	).toBe(200);
	expect((await request('POST', event + '/publish', cookie)).status).toBe(200);
	const response = await request('GET', publicPath);
	expect(response.status).toBe(200);
	expect(response.headers.get('cache-control')).toBe('public, max-age=30');
	expect(response.headers.get('content-type')).toBe('image/webp');
	const detail = await request('GET', 'public/events/' + id);
	expect(await detail.json()).toMatchObject({ coverUrl: '/api/' + publicPath + '?size=thumb' });
	const results = await request('GET', 'public/branches/JKT/events');
	expect(await results.json()).toMatchObject({
		items: [{ id, coverUrl: '/api/' + publicPath + '?size=thumb' }]
	});
	expect((await request('POST', event + '/unpublish', cookie)).status).toBe(200);
	expect((await request('GET', publicPath)).status).toBe(404);
});

test('replacements and removal soft-delete attachments and audit the cover change', async () => {
	const { id, cookie, path } = await setup();
	await upload(path, cookie, fixture());
	await upload(path, cookie, fixture());
	const rows =
		await db.$client`select id, deleted_at from attachments where owner_id = ${id} order by id`;
	expect(rows.map(({ deleted_at }) => deleted_at === null)).toEqual([false, true]);
	expect((await request('DELETE', path, cookie)).status).toBe(200);
	expect((await request('GET', path, cookie)).status).toBe(404);
	const audits =
		await db.$client`select action, diff from audit_logs where entity_id = ${id} and action = 'event.updated' order by id`;
	expect(audits.map(({ diff }) => diff)).toEqual([
		{ cover: { before: null, after: rows[0].id } },
		{ cover: { before: rows[0].id, after: rows[1].id } },
		{ cover: { before: rows[1].id, after: null } }
	]);
});

test('another branch cannot read or change a staff cover', async () => {
	const { path, cookie } = await setup();
	expect((await upload(path, cookie, fixture())).status).toBe(200);
	const branch = await otherBranch();
	const admin = await scheduleStaff(branch, 'East Admin', 'branch_admin');
	expect((await admin.send('GET', path)).status).toBe(404);
	expect((await admin.send('DELETE', path)).status).toBe(404);
});
