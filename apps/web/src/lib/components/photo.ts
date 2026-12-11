export type Crop = { x: number; y: number; width: number; height: number };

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
