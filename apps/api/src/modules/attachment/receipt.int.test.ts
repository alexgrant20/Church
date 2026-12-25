import { afterEach, beforeEach, expect, test } from 'bun:test';
import sharp from 'sharp';
import { db } from '../../db/client';
import { attachments } from '../../db/schema';
import { resetDb, withTestApp } from '../../db/test-setup';
import { cookieFor, financeFixture, today } from '../finance/test-fixtures';
import { removePhotoFiles } from './store';

beforeEach(resetDb);
afterEach(async () => {
	const files = await db.select().from(attachments);
	await Promise.all(files.map(({ fileKey, thumbKey }) => removePhotoFiles(fileKey, thumbKey)));
});

async function upload(id: string, cookie: string, width: number, height: number) {
	const image = sharp({ create: { width, height, channels: 3, background: 'white' } });
	const body = new FormData();
	body.set('photo', new Blob([await image.png().toBuffer()]), 'receipt.png');
	return (await withTestApp()).handle(
		new Request('http://localhost/api/finance-entries/' + id + '/receipt', {
			method: 'PUT',
			headers: { cookie },
			body
		})
	);
}

test('a receipt keeps its whole shape, is never cached, and goes with its entry', async () => {
	const f = await financeFixture();
	const id = await f.add(f.expense());
	const path = 'finance-entries/' + id + '/receipt';
	await f.refused(f.send('GET', path), 404);
	expect((await upload(id, f.cookie, 3000, 1500)).status).toBe(200);
	const response = await f.send('GET', path + '?size=full');
	expect(response.headers.get('cache-control')).toBe('private, no-store');
	const size = await sharp(await response.arrayBuffer()).metadata();
	expect([size.width, size.height]).toEqual([1600, 800]);
	// A small photo is not blown up.
	const { receiptId } = await (await upload(id, f.cookie, 300, 900)).json();
	const [entry] = (await f.ok('GET', f.path + '/entries?month=' + today().slice(0, 7))).items;
	expect(entry.receiptId).toBe(receiptId);
	expect(await db.select().from(attachments)).toMatchObject([{}, { width: 300, height: 900 }]);

	const admin = await cookieFor(f.branchId, 'branch_admin');
	expect((await upload(id, admin, 10, 10)).status).toBe(403);
	await f.ok('DELETE', path);
	await f.refused(f.send('GET', path), 404);
	await upload(id, f.cookie, 10, 10);
	await f.ok('DELETE', 'finance-entries/' + id);
	await f.refused(f.send('GET', path), 404);
});

test('only an expense takes a receipt', async () => {
	const f = await financeFixture();
	const income = f.expense({ kind: 'income', categoryId: f.categories.donation });
	const response = await upload(await f.add(income), f.cookie, 10, 10);
	expect(response.status).toBe(400);
	expect(await db.select().from(attachments)).toEqual([]);
});
