<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';

	let {
		title,
		request,
		load,
		errorText,
		children,
		action,
		framed = true
	}: {
		title: string;
		request: Promise<T> | null;
		load: () => Promise<T>;
		errorText: string;
		children: Snippet<[T]>;
		action?: Snippet;
		framed?: boolean;
	} = $props();
	let retry = $state<Promise<T> | null>(null);
</script>

<section
	aria-label={title}
	class={['grid min-w-0 gap-2', framed && 'border-border bg-surface rounded-xl border p-4']}
>
	{#if action}
		<div class="flex flex-wrap items-center justify-between gap-x-2">
			<h2 class="font-semibold">{title}</h2>
			{@render action()}
		</div>
	{:else}<h2 class="font-semibold">{title}</h2>{/if}
	{#await retry ?? request}
		<SkeletonRows rows={2} columns={['minmax(0, 1fr)']} />
	{:then value}
		{#if value !== null}{@render children(value)}{/if}
	{:catch}
		<BlockError text={errorText} onretry={() => (retry = load())} />
	{/await}
</section>
