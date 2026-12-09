<script lang="ts">
	import { onDestroy } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { drawSquare, exportSquareJpeg, squareCrop } from './photo';
	import { Button } from './ui/button';
	import { Label } from './ui/label';

	let {
		onDone,
		uploadError = m.photo_upload_error()
	}: {
		onDone: (blob: Blob) => void | Promise<void>;
		uploadError?: string;
	} = $props();

	const id = $props.id();
	let canvas = $state<HTMLCanvasElement>();
	let image = $state<ImageBitmap>();
	let zoom = $state(1);
	let x = $state(0.5);
	let y = $state(0.5);
	let busy = $state<'loading' | 'uploading'>();
	let error = $state<'size' | 'decode' | 'upload'>();
	let drag: { id: number; x: number; y: number } | undefined;
	let closed = false;
	const crop = $derived(image && squareCrop(image.width, image.height, zoom, x, y));

	onDestroy(() => {
		closed = true;
		image?.close();
	});

	$effect(() => {
		if (canvas && image && crop) drawSquare(canvas, image, crop);
	});

	function pick() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/*,.heic,.heif';
		input.hidden = true;
		input.addEventListener(
			'change',
			() => {
				const file = input.files?.[0];
				if (file) void load(file);
			},
			{ once: true }
		);
		input.click();
	}

	async function load(file: File) {
		error = undefined;
		if (file.size > 5_000_000) {
			error = 'size';
			return;
		}
		busy = 'loading';
		try {
			const next = await createImageBitmap(file, { imageOrientation: 'from-image' });
			if (closed) return next.close();
			image?.close();
			image = next;
			x = y = 0.5;
			zoom = 1;
		} catch {
			error = 'decode';
		} finally {
			busy = undefined;
		}
	}

	async function save() {
		if (!image || !crop || busy) return;
		busy = 'uploading';
		error = undefined;
		try {
			await onDone(await exportSquareJpeg(image, crop));
			if (closed) return;
			image.close();
			image = undefined;
		} catch {
			error = 'upload';
		} finally {
			busy = undefined;
		}
	}

	function pan(dx: number, dy: number) {
		if (!image || !crop) return;
		x = Math.min(
			1 - crop.size / (2 * image.width),
			Math.max(crop.size / (2 * image.width), (crop.x + crop.size / 2 + dx) / image.width)
		);
		y = Math.min(
			1 - crop.size / (2 * image.height),
			Math.max(crop.size / (2 * image.height), (crop.y + crop.size / 2 + dy) / image.height)
		);
	}

	function start(event: PointerEvent) {
		if (!canvas || !event.isPrimary || event.button !== 0) return;
		canvas.setPointerCapture(event.pointerId);
		drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
	}

	function move(event: PointerEvent) {
		if (!canvas || drag?.id !== event.pointerId || !crop) return;
		const scale = crop.size / canvas.getBoundingClientRect().width;
		pan((drag.x - event.clientX) * scale, (drag.y - event.clientY) * scale);
		drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
	}

	function useKeys(event: KeyboardEvent) {
		const movement = {
			ArrowLeft: [-1, 0],
			ArrowRight: [1, 0],
			ArrowUp: [0, -1],
			ArrowDown: [0, 1]
		};
		const direction = movement[event.key as keyof typeof movement];
		if (!direction || !crop) return;
		event.preventDefault();
		pan((direction[0] * crop.size) / 20, (direction[1] * crop.size) / 20);
	}
</script>

<div class="density-member grid min-w-0 gap-3">
	{#if image && crop}
		<p id="{id}-hint"><small>{m.photo_crop_hint()}</small></p>
		<canvas
			width="512"
			height="512"
			bind:this={canvas}
			aria-label={m.photo_crop_area()}
			aria-describedby="{id}-hint"
			tabindex="0"
			data-source-size={`${image.width}×${image.height}`}
			class="border-control aspect-square w-full max-w-80 touch-none rounded-lg border"
			onpointerdown={start}
			onpointermove={move}
			onlostpointercapture={() => (drag = undefined)}
			onkeydown={useKeys}
		></canvas>
		<div class="grid gap-1">
			<Label for="{id}-zoom">{m.photo_zoom()}</Label>
			<input
				id="{id}-zoom"
				type="range"
				min="1"
				max="3"
				step="0.05"
				bind:value={zoom}
				disabled={!!busy}
				class="zoom bg-raised min-h-12 w-full max-w-80 appearance-none rounded-md px-3"
			/>
		</div>
		{#if error !== 'upload'}
			<Button
				class="min-h-14 w-full"
				onclick={save}
				loading={busy === 'uploading'}
				disabled={!!busy}>{m.photo_use()}</Button
			>
		{/if}
	{/if}
	{#if error}
		<p role="alert" class="text-negative">
			{error === 'size'
				? m.photo_too_large()
				: error === 'decode'
					? m.photo_decode_error()
					: uploadError}
		</p>
		<Button
			variant="secondary"
			loading={busy === 'uploading'}
			onclick={error === 'upload' ? save : pick}>{m.retry()}</Button
		>
	{:else}
		<Button variant="secondary" onclick={pick} disabled={!!busy} loading={busy === 'loading'}
			>{m.photo_choose()}</Button
		>
	{/if}
</div>

<style>
	.zoom::-webkit-slider-runnable-track {
		height: 0.25rem;
		border-radius: 1rem;
		background: var(--control);
	}
	.zoom::-moz-range-track {
		height: 0.25rem;
		border-radius: 1rem;
		background: var(--control);
	}
	.zoom::-webkit-slider-thumb {
		appearance: none;
		width: 1.25rem;
		height: 1.25rem;
		margin-top: -0.5rem;
		border-radius: 50%;
		background: var(--text);
	}
	.zoom::-moz-range-thumb {
		width: 1.25rem;
		height: 1.25rem;
		border: 0;
		border-radius: 50%;
		background: var(--text);
	}
</style>
