import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../../config';

export function photoPath(key: string) {
	return join(config.UPLOAD_DIR, key + '.webp');
}

export async function removePhotoFiles(fileKey: string, thumbKey: string) {
	await Promise.allSettled([fileKey, thumbKey].map((key) => unlink(photoPath(key))));
}

export async function writePhotoFiles(full: Buffer, thumb: Buffer) {
	const fileKey = crypto.randomUUID();
	const thumbKey = crypto.randomUUID();
	const fullPath = photoPath(fileKey);
	const thumbPath = photoPath(thumbKey);
	await mkdir(config.UPLOAD_DIR, { recursive: true, mode: 0o750 });
	try {
		await writeFile(fullPath + '.tmp', full, { flag: 'wx' });
		await writeFile(thumbPath + '.tmp', thumb, { flag: 'wx' });
		await rename(fullPath + '.tmp', fullPath);
		await rename(thumbPath + '.tmp', thumbPath);
		return { fileKey, thumbKey };
	} catch (error) {
		await removePhotoFiles(fileKey, thumbKey);
		await Promise.allSettled([unlink(fullPath + '.tmp'), unlink(thumbPath + '.tmp')]);
		throw error;
	}
}
