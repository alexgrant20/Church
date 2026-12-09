<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import MarkdownView from './MarkdownView.svelte';
	import TextLink from './TextLink.svelte';
	import { serviceDay, type Density } from './service-format';

	let {
		title,
		body,
		eventDate,
		linkUrl,
		density
	}: {
		title: string;
		body: string;
		eventDate?: string | null;
		linkUrl?: string | null;
		density: Density;
	} = $props();
</script>

<article
	data-print-item
	class:density-member={density === 'member'}
	class="border-border bg-surface grid min-w-0 gap-2 rounded-xl border p-4 wrap-anywhere"
>
	<h3 class="font-semibold">{title}</h3>
	{#if eventDate}
		<p class="text-muted tabular-nums"><small>{serviceDay(eventDate, 'UTC', true)}</small></p>
	{/if}
	<MarkdownView value={body} />
	{#if linkUrl && /^https:\/\//i.test(linkUrl)}
		<TextLink
			href={linkUrl}
			target="_blank"
			rel="noopener noreferrer"
			data-no-print
			class={[
				'inline-flex w-fit items-center py-2 underline underline-offset-4',
				density === 'member' && 'min-h-12'
			]}>{m.announcement_details()}</TextLink
		>
	{/if}
</article>
