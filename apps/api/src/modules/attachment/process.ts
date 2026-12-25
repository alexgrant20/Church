import sharp from 'sharp';
import { ValidationError } from '../../errors';

export const maxPhotoBytes = 5_242_880;

function supportedSignature(bytes: Uint8Array) {
	const header = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.byteLength, 12));
	return (
		header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
		header.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
		(header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP')
	);
}

async function processImage(
	bytes: Uint8Array,
	fullSize: [number, number],
	thumbSize: [number, number],
	fit: 'cover' | 'inside' = 'cover'
) {
	if (bytes.byteLength > maxPhotoBytes)
		throw new ValidationError({ photo: 'error_photo_too_large' });
	if (!supportedSignature(bytes)) throw new ValidationError({ photo: 'error_photo_type' });
	const image = sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' });
	try {
		const { format } = await image.metadata();
		if (format !== 'jpeg' && format !== 'png' && format !== 'webp') {
			throw new ValidationError({ photo: 'error_photo_type' });
		}
		const render = ([width, height]: [number, number]) =>
			image
				.clone()
				.rotate()
				.resize(width, height, { fit, withoutEnlargement: fit === 'inside' })
				.webp({ quality: 80 })
				.toBuffer({ resolveWithObject: true });
		const [full, thumb] = await Promise.all([render(fullSize), render(thumbSize)]);
		return {
			full: full.data,
			thumb: thumb.data,
			width: full.info.width,
			height: full.info.height
		};
	} catch (error) {
		if (error instanceof ValidationError) throw error;
		throw new ValidationError({ photo: 'error_photo_unreadable' });
	}
}

export function processPhoto(bytes: Uint8Array) {
	return processImage(bytes, [512, 512], [128, 128]);
}

export function processCover(bytes: Uint8Array) {
	return processImage(bytes, [1200, 675], [400, 225]);
}

// The whole receipt is kept, at a size where printed text stays readable.
export function processReceipt(bytes: Uint8Array) {
	return processImage(bytes, [1600, 1600], [400, 400], 'inside');
}
