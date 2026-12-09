<script lang="ts">
	import type { SummaryTeaser } from '@grii/shared';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import MarkdownView from '$lib/components/MarkdownView.svelte';

	let { summary, showDate = false }: { summary: SummaryTeaser; showDate?: boolean } = $props();
	const date = $derived(serviceDay(summary.startsAt, summary.timezone));
</script>

<article class="border-border bg-surface grid min-w-0 gap-1 rounded-xl border p-4">
	<h3 class="font-semibold">{summary.sermonTitle ?? summary.name}</h3>
	{#if showDate}
		<small class="text-muted"
			>{summary.speaker
				? m.summary_date_speaker({ date, speaker: summary.speaker.name })
				: date}</small
		>
		{#if summary.excerpt}<MarkdownView value={summary.excerpt} excerptLines={3} />{/if}
	{:else if summary.speaker}
		<small class="text-muted">{summary.speaker.name}</small>
	{/if}
	<TextLink
		href={'/worship/' + summary.id}
		class="inline-flex min-h-12 w-fit items-center"
		aria-label={m.read_named_summary({ title: summary.sermonTitle ?? summary.name })}
		>{m.read_summary()}</TextLink
	>
</article>
