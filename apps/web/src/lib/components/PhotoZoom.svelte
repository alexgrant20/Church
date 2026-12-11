<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { Label } from './ui/label';

	let { value = $bindable(1), disabled }: { value?: number; disabled: boolean } = $props();
	const id = $props.id();
</script>

<div class="grid gap-1">
	<Label for={id}>{m.photo_zoom()}</Label>
	<input
		{id}
		type="range"
		min="1"
		max="3"
		step="0.05"
		bind:value
		{disabled}
		class="zoom bg-raised min-h-12 w-full max-w-80 appearance-none rounded-md px-3"
	/>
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
