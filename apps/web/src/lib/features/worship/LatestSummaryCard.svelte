<script lang="ts">
	import type { BulletinHome } from '@grii/shared';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import HomeBlock from './HomeBlock.svelte';
	import MarkdownView from '$lib/components/MarkdownView.svelte';

	let {
		request,
		load
	}: { request: Promise<BulletinHome> | null; load: () => Promise<BulletinHome> } = $props();
</script>

<HomeBlock title={m.latest_sermon_summary()} {request} {load} errorText={m.load_summary_error()}>
	{#snippet children({ latestSummary })}
		{#if latestSummary}
			<h3 class="font-medium">{latestSummary.sermonTitle ?? latestSummary.name}</h3>
			{#if latestSummary.speaker}<small class="text-muted">{latestSummary.speaker.name}</small>{/if}
			{#if latestSummary.excerpt}<MarkdownView
					value={latestSummary.excerpt}
					excerptLines={2}
				/>{/if}
			<TextLink
				href={'/worship/' + latestSummary.id}
				class="inline-flex min-h-12 w-fit items-center">{m.read_summary()}</TextLink
			>
		{:else}<EmptyState text={m.no_sermon_summaries()} />{/if}
	{/snippet}
</HomeBlock>
