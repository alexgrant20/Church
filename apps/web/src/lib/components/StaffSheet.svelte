<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Sheet from './ui/sheet';
	let {
		open = $bindable(false),
		title,
		description,
		children
	}: {
		open?: boolean;
		title: string;
		description?: string;
		children: Snippet;
	} = $props();
</script>

<Sheet.Root bind:open>
	<Sheet.Content class="staff-side-sheet">
		<Sheet.Title class="pr-10 text-lg font-semibold">{title}</Sheet.Title>
		{#if description}<Sheet.Description class="text-muted -mt-3">{description}</Sheet.Description
			>{/if}
		{@render children()}
	</Sheet.Content>
</Sheet.Root>

<style>
	:global([data-slot='sheet-content'].staff-side-sheet) {
		max-height: 90dvh;
		overflow-y: auto;
	}
	@media (min-width: 641px) {
		:global([data-slot='sheet-content'].staff-side-sheet) {
			inset: 0 0 0 auto;
			width: min(100%, 29rem);
			max-height: 100dvh;
			border-radius: 0;
			align-content: start;
		}
		:global([data-slot='sheet-content'].staff-side-sheet::before) {
			display: none;
		}
	}
</style>
