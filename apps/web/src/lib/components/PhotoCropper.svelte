<script lang="ts">
	import { onDestroy } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { cropRect, drawCrop, exportJpeg } from './photo';
	import { Button } from './ui/button';
	import PhotoZoom from './PhotoZoom.svelte';

	let {
		onDone,
		aspect = 1,
		density = 'member',
		uploadError = m.photo_upload_error()
	}: {
		onDone: (blob: Blob) => void | Promise<void>;
		uploadError?: string;
		aspect?: number;
		density?: 'staff' | 'member';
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
	const crop = $derived(image && cropRect(image, aspect, zoom, x, y));
	const width = $derived(aspect === 1 ? 512 : 1200);
	const height = $derived(Math.round(width / aspect));

	onDestroy(() => {
		closed = true;
		image?.close();
	});

	$effect(() => {
		if (canvas && image && crop) drawCrop(canvas, image, crop);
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
		if (!image || !canvas || busy) return;
		busy = 'uploading';
		error = undefined;
		try {
			await onDone(await exportJpeg(canvas, width, height));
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
			1 - crop.width / (2 * image.width),
			Math.max(crop.width / (2 * image.width), (crop.x + crop.width / 2 + dx) / image.width)
		);
		y = Math.min(
			1 - crop.height / (2 * image.height),
			Math.max(crop.height / (2 * image.height), (crop.y + crop.height / 2 + dy) / image.height)
		);
	}

	function start(event: PointerEvent) {
		if (!canvas || !event.isPrimary || event.button !== 0) return;
		canvas.setPointerCapture(event.pointerId);
		drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
	}

	function move(event: PointerEvent) {
		if (!canvas || drag?.id !== event.pointerId || !crop) return;
		const scale = crop.width / canvas.getBoundingClientRect().width;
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
		pan((direction[0] * crop.width) / 20, (direction[1] * crop.height) / 20);
	}
</script>

<div class={['grid min-w-0 gap-3', density === 'member' && 'density-member']}>
	{#if image && crop}
		<p id="{id}-hint"><small>{m.photo_crop_hint()}</small></p>
		<canvas
			{width}
			{height}
			bind:this={canvas}
			aria-label={m.photo_crop_area()}
			aria-describedby="{id}-hint"
			tabindex="0"
			data-source-size={`${image.width}×${image.height}`}
			class="border-control w-full max-w-80 touch-none rounded-lg border"
			onpointerdown={start}
			onpointermove={move}
			onlostpointercapture={() => (drag = undefined)}
			onkeydown={useKeys}
		></canvas>
		<PhotoZoom bind:value={zoom} disabled={!!busy} />
		{#if error !== 'upload'}
			<Button
				class={density === 'member' ? 'min-h-14 w-full' : undefined}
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
