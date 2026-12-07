<script lang="ts" generics="T">
	import { untrack, type Snippet } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import BlockError from './BlockError.svelte';
	import SkeletonRows from './SkeletonRows.svelte';

	let {
		load,
		key,
		row,
		empty,
		resetKey,
		errorText,
		list,
		columns = ['minmax(0, 1fr)']
	}: {
		load: (cursor: string | null) => Promise<{ items: T[]; nextCursor: string | null }>;
		key: (item: T) => string;
		row: Snippet<[T]>;
		empty: Snippet;
		resetKey: unknown;
		errorText: string;
		list?: Snippet<[Snippet]>;
		columns?: string[];
	} = $props();

	const items = new SvelteMap<string, T>();
	let cursor = $state<string | null>(null);
	let busy = $state(true);
	let failed = $state(false);
	let revision = 0;

	async function loadPage() {
		if (busy) return;
		const started = revision;
		busy = true;
		failed = false;
		try {
			const page = await load(cursor);
			if (started !== revision) return;
			for (const item of page.items) items.set(key(item), item);
			cursor = page.nextCursor;
		} catch {
			if (started === revision) failed = true;
		} finally {
			if (started === revision) busy = false;
		}
	}

	$effect(() => {
		void resetKey;
		items.clear();
		cursor = null;
		busy = false;
		untrack(() => void loadPage());
		// A response for an old search or branch must never repopulate this list.
		return () => {
			revision++;
		};
	});

	function nextPage(node: HTMLElement) {
		const observer = new IntersectionObserver(([entry]) => {
			if (entry.isIntersecting && node.isConnected) void loadPage();
		});
		observer.observe(node);
		return { destroy: () => observer.disconnect() };
	}
</script>

{#snippet rows()}
	{#each items as [id, item] (id)}{@render row(item)}{/each}
{/snippet}

{#if list}{@render list(rows)}{:else}{@render rows()}{/if}
{#if busy}
	<SkeletonRows rows={3} {columns} />
{:else if failed}
	<BlockError text={errorText} onretry={loadPage} />
{:else if !items.size}
	{@render empty()}
{:else if cursor}
	<div class="h-px" aria-hidden="true" use:nextPage></div>
{/if}
