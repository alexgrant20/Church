<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';

	type Detector = { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> };
	type DetectorConstructor = new (options: { formats: string[] }) => Detector;
	let { oncode, fallback }: { oncode: (code: string) => void; fallback: () => void } = $props();
	let showing = $state(false);
	let problem = $state('');
	let video = $state<HTMLVideoElement>();
	let stream: MediaStream | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let generation = 0;

	function stop() {
		generation++;
		clearTimeout(timer);
		for (const track of stream?.getTracks() ?? []) track.stop();
		if (video) video.srcObject = null;
		stream = undefined;
		showing = false;
	}

	function close() {
		stop();
		fallback();
	}

	onDestroy(stop);

	async function detect(detector: Detector, source: HTMLVideoElement, started: number) {
		try {
			const values =
				source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
					? await detector.detect(source)
					: [];
			if (started !== generation) return;
			const code = values
				.map(({ rawValue }) => rawValue.trim().toUpperCase())
				.find((value) => /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(value));
			if (code) {
				close();
				oncode(code);
				return;
			}
			timer = setTimeout(() => void detect(detector, source, started), 120);
		} catch {
			if (started === generation) close();
		}
	}

	async function scan() {
		if (showing) return;
		const detector = (window as Window & { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
		if (!('BarcodeDetector' in window) || !detector || !navigator.mediaDevices) {
			problem = m.scan_not_supported();
			return fallback();
		}
		problem = '';
		const started = ++generation;
		showing = true;
		try {
			const camera = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: 'environment' }
			});
			await tick();
			if (started !== generation || !video) {
				for (const track of camera.getTracks()) track.stop();
				return;
			}
			stream = camera;
			video.srcObject = camera;
			await video.play();
			if (started === generation)
				void detect(new detector({ formats: ['qr_code'] }), video, started);
		} catch {
			if (started !== generation) return;
			problem = m.scan_no_camera();
			close();
		}
	}
</script>

<div class="grid gap-2">
	{#if showing}
		<video
			bind:this={video}
			playsinline
			muted
			class="bg-raised aspect-video w-full rounded-lg object-contain"
			aria-label={m.event_door_camera()}
		></video>
		<Button variant="secondary" onclick={close}>{m.event_door_stop_scan()}</Button>
	{:else}
		<Button variant="secondary" onclick={scan}>{m.event_door_scan()}</Button>
		{#if problem}<p role="status" class="text-muted">{problem}</p>{/if}
	{/if}
</div>
