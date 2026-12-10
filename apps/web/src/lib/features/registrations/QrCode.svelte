<script lang="ts">
	import { encode } from 'uqr';

	let { text, label }: { text: string; label: string } = $props();
	const qr = $derived(encode(text, { border: 2 }));
	// One path of unit squares keeps the SVG small and crisp at any print size.
	const path = $derived(
		qr.data
			.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])))
			.join('')
	);
</script>

<svg
	role="img"
	aria-label={label}
	viewBox="0 0 {qr.size} {qr.size}"
	shape-rendering="crispEdges"
	class="qr-code"
>
	<rect width={qr.size} height={qr.size} fill="#ffffff" />
	<path d={path} fill="#000000" />
</svg>

<style>
	.qr-code {
		width: 10rem;
		max-width: 100%;
		height: auto;
		aspect-ratio: 1;
	}
	@media print {
		.qr-code {
			width: 8cm;
			height: 8cm;
		}
	}
</style>
