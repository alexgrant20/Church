import { expect, spyOn, test } from 'bun:test';
import * as fs from 'node:fs/promises';
import { basename } from 'node:path';
import { config } from '../../config';
import { photoPath, writePhotoFiles } from './store';

test('publishes both WebPs under random keys and removes the temporary names', async () => {
	const { fileKey, thumbKey } = await writePhotoFiles(Buffer.from('full'), Buffer.from('thumb'));
	try {
		expect(fileKey).not.toBe(thumbKey);
		for (const [key, contents] of [
			[fileKey, 'full'],
			[thumbKey, 'thumb']
		]) {
			expect(key).toMatch(/^[\da-f-]{36}$/);
			expect(await fs.readFile(photoPath(key), 'utf8')).toBe(contents);
			expect(await Bun.file(photoPath(key) + '.tmp').exists()).toBe(false);
		}
	} finally {
		await Promise.all([fileKey, thumbKey].map((key) => fs.unlink(photoPath(key))));
	}
});

test('cleans up if the second rename fails', async () => {
	await fs.mkdir(config.UPLOAD_DIR, { recursive: true });
	const before = await fs.readdir(config.UPLOAD_DIR);
	const original = fs.rename;
	const rename = spyOn(fs, 'rename')
		.mockImplementationOnce(original)
		.mockImplementationOnce(async (path) => {
			throw new Error('Cannot rename ' + basename(String(path)));
		});
	try {
		await expect(writePhotoFiles(Buffer.from('full'), Buffer.from('thumb'))).rejects.toThrow(
			'Cannot rename'
		);
		expect(await fs.readdir(config.UPLOAD_DIR)).toEqual(before);
	} finally {
		rename.mockRestore();
	}
});
