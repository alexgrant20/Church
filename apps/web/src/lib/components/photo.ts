type Crop = { x: number; y: number; width: number; height: number };

export function cropRect(
	image: { width: number; height: number },
	aspect: number,
	zoom = 1,
	x = 0.5,
	y = 0.5
): Crop {
	const width = Math.min(image.width, image.height * aspect) / zoom;
	const height = width / aspect;
	return {
		x: Math.max(0, Math.min(image.width - width, image.width * x - width / 2)),
		y: Math.max(0, Math.min(image.height - height, image.height * y - height / 2)),
		width,
		height
	};
}

export const maxPhotoSize = 5_000_000;

export function pickPhoto(onpick: (file: File) => void) {
	const input = document.createElement('input');
	input.type = 'file';
	input.accept = 'image/*,.heic,.heif';
	input.hidden = true;
	input.addEventListener(
		'change',
		() => {
			const file = input.files?.[0];
			if (file) onpick(file);
		},
		{ once: true }
	);
	input.click();
}

/** The whole photo as a JPEG no larger than `side`, for photos that must not be cropped. */
export async function fitJpeg(file: File, side: number) {
	const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
	const { width, height } = image;
	const scale = Math.min(1, side / Math.max(width, height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(width * scale);
	canvas.height = Math.round(height * scale);
	drawCrop(canvas, image, { x: 0, y: 0, width, height });
	image.close();
	return exportJpeg(canvas, canvas.width, canvas.height);
}

export function drawCrop(canvas: HTMLCanvasElement, source: ImageBitmap, crop: Crop) {
	const context = canvas.getContext('2d', { alpha: false });
	if (!context) throw new Error('Canvas context unavailable');
	context.fillStyle = 'white';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(
		source,
		crop.x,
		crop.y,
		crop.width,
		crop.height,
		0,
		0,
		canvas.width,
		canvas.height
	);
}

export function exportJpeg(
	canvas: HTMLCanvasElement,
	width: number,
	height: number
): Promise<Blob> {
	const output = document.createElement('canvas');
	output.width = width;
	output.height = height;
	const context = output.getContext('2d', { alpha: false });
	if (!context) throw new Error('Canvas context unavailable');
	context.drawImage(canvas, 0, 0, width, height);
	return new Promise((resolve, reject) => {
		output.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('JPEG encoding failed'))),
			'image/jpeg',
			0.85
		);
	});
}
