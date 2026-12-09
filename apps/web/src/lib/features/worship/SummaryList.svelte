<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { getServices } from './public-api';
	import SummaryEntry from './SummaryEntry.svelte';

	let { code }: { code: string } = $props();
</script>

<section class="grid min-w-0 gap-3">
	<h2 class="font-semibold">{m.services_past_summaries()}</h2>
	<InfiniteList
		load={(cursor) => getServices(code, 'past', cursor)}
		resetKey={code}
		key={(service) => service.id}
		errorText={m.load_summary_error()}
		notFoundText={m.page_not_found_message()}
	>
		{#snippet row(item)}
			{#if 'sermonTitle' in item}<SummaryEntry summary={item} showDate />{/if}
		{/snippet}
		{#snippet empty()}<EmptyState text={m.no_sermon_summaries()} />{/snippet}
	</InfiniteList>
</section>
