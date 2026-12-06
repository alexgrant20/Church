<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Preview } from './preview';
	import { m } from '$lib/paraglide/messages.js';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { Button } from '$lib/components/ui/button';

	let {
		id,
		title,
		preview,
		reset,
		children,
		handles = []
	}: {
		id: string;
		title: string;
		preview: Preview;
		reset: () => void;
		children: Snippet;
		handles?: Preview[];
	} = $props();
</script>

<section {id} aria-labelledby="{id}-heading" class="guide-section">
	<h2 id="{id}-heading">{title}</h2>
	<div class="grid min-w-0 content-start justify-items-start gap-3">
		{#if preview === 'loading' && !handles.includes(preview)}
			<div class="w-full"><SkeletonRows rows={1} columns={['1fr']} /></div>
		{:else if preview === 'empty' && !handles.includes(preview)}
			<EmptyState text={m.preview_empty()} />
			<Button variant="secondary" onclick={reset}>{m.show_example()}</Button>
		{:else if preview === 'error' && !handles.includes(preview)}
			<BlockError text={m.preview_load_error()} onretry={reset} />
		{:else}
			{@render children()}
			{#if preview === 'disabled'}<small id="{id}-reason">{m.readonly_reason()}</small>{/if}
		{/if}
	</div>
</section>
