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

async function processImage<Width extends number, Height extends number>(
	bytes: Uint8Array,
	width: Width,
	height: Height,
	thumbWidth: number,
	thumbHeight: number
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
		const render = (width: number, height: number) =>
			image
				.clone()
				.rotate()
				.resize(width, height, { fit: 'cover' })
				.webp({ quality: 80 })
				.toBuffer();
		const [full, thumb] = await Promise.all([
			render(width, height),
			render(thumbWidth, thumbHeight)
		]);
		return { full, thumb, width, height };
	} catch (error) {
		if (error instanceof ValidationError) throw error;
		throw new ValidationError({ photo: 'error_photo_unreadable' });
	}
}

export function processPhoto(bytes: Uint8Array) {
	return processImage(bytes, 512, 512, 128, 128);
}

export function processCover(bytes: Uint8Array) {
	return processImage(bytes, 1200, 675, 400, 225);
}
