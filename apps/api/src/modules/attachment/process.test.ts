import { expect, test } from 'bun:test';
import sharp from 'sharp';
import { processPhoto } from './process';

async function fixture(name: string) {
	return new Uint8Array(await Bun.file(import.meta.dir + '/fixtures/' + name).arrayBuffer());
}

test('rotates the JPEG before resizing and strips EXIF, ICC, and XMP', async () => {
	const bytes = await fixture('gps-orientation.jpg');
	const source = await sharp(bytes).metadata();
	expect(source.orientation).toBe(6);
	expect(source.exif?.includes('N')).toBe(true);
	const { full, thumb, width, height } = await processPhoto(bytes);
	expect({ width, height }).toEqual({ width: 512, height: 512 });
	const metadata = await sharp(full).metadata();
	expect(metadata).toMatchObject({ format: 'webp', width: 512, height: 512 });
	expect(metadata.exif).toBeUndefined();
	expect(metadata.icc).toBeUndefined();
	expect(metadata.xmp).toBeUndefined();
	expect(await sharp(thumb).metadata()).toMatchObject({ format: 'webp', width: 128, height: 128 });
	const [red, green, blue] = await sharp(full)
		.extract({ left: 256, top: 2, width: 1, height: 1 })
		.raw()
		.toBuffer();
	expect(red).toBeGreaterThan(200);
	expect(green).toBeLessThan(50);
	expect(blue).toBeLessThan(50);
});

test('re-encodes a renamed PNG without its script text chunk', async () => {
	const bytes = await fixture('png-with-text.jpg');
	expect(Buffer.from(bytes).includes('<script>')).toBe(true);
	const { full, thumb } = await processPhoto(bytes);
	expect((await sharp(full).metadata()).format).toBe('webp');
	expect(full.includes('script')).toBe(false);
	expect(thumb.includes('script')).toBe(false);
});

test.each(['svg.jpg', 'sample.pdf', 'sample.heic'])('rejects unsupported type %s', async (name) => {
	await expect(processPhoto(await fixture(name))).rejects.toMatchObject({
		fields: { photo: 'error_photo_type' }
	});
});

test('rejects an oversized input before reading its format', async () => {
	await expect(processPhoto(new Uint8Array(5_242_881))).rejects.toMatchObject({
		fields: { photo: 'error_photo_too_large' }
	});
});

test('rejects a small PNG with 400 million input pixels', async () => {
	const bytes = await sharp({
		create: { width: 20_000, height: 20_000, channels: 3, background: 'black' },
		limitInputPixels: false
	})
		.toColourspace('b-w')
		.png()
		.toBuffer();
	expect(bytes.length).toBeLessThan(5_242_880);
	await expect(processPhoto(bytes)).rejects.toMatchObject({
		fields: { photo: 'error_photo_unreadable' }
	});
}, 20_000);

test('rejects a truncated JPEG', async () => {
	const bytes = await fixture('gps-orientation.jpg');
	await expect(processPhoto(bytes.subarray(0, bytes.length - 100))).rejects.toMatchObject({
		fields: { photo: 'error_photo_unreadable' }
	});
});
