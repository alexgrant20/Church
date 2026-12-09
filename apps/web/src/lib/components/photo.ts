export type Square = { x: number; y: number; size: number };

export function squareCrop(
	width: number,
	height: number,
	zoom: number,
	x: number,
	y: number
): Square {
	const size = Math.min(width, height) / zoom;
	const clamp = (position: number, max: number) => Math.max(0, Math.min(max, position - size / 2));
	return { x: clamp(width * x, width - size), y: clamp(height * y, height - size), size };
}

export function drawSquare(canvas: HTMLCanvasElement, source: ImageBitmap, crop: Square) {
	const context = canvas.getContext('2d', { alpha: false });
	if (!context) throw new Error('Canvas context unavailable');
	context.fillStyle = 'white';
	context.fillRect(0, 0, canvas.width, canvas.height);
	context.drawImage(
		source,
		crop.x,
		crop.y,
		crop.size,
		crop.size,
		0,
		0,
		canvas.width,
		canvas.height
	);
}

export async function exportSquareJpeg(
	source: ImageBitmap,
	crop: Square,
	size = 512
): Promise<Blob> {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = size;
	drawSquare(canvas, source, crop);
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => (blob ? resolve(blob) : reject(new Error('JPEG encoding failed'))),
			'image/jpeg',
			0.85
		);
	});
}
