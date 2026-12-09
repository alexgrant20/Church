<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import MyServiceRow from './MyServiceRow.svelte';
	import { loadMyServices } from './sermons';

	let { when, viewerZone }: { when: 'upcoming' | 'past'; viewerZone?: string | null } = $props();
	const past = $derived(when === 'past');
	const title = $derived(past ? m.services_past() : m.services_upcoming());
</script>

<section class="min-w-0">
	<h2 class="border-rule border-b pb-2 text-base font-semibold">{title}</h2>
	<InfiniteList
		load={(cursor) => loadMyServices(when, cursor)}
		resetKey={when}
		key={(item) => item.id}
		errorText={m.services_load_error()}
	>
		{#snippet row(item)}<MyServiceRow {item} {past} {viewerZone} />{/snippet}
		{#snippet empty()}<EmptyState
				text={past ? m.no_my_past_services() : m.no_my_upcoming_services()}
			/>{/snippet}
	</InfiniteList>
</section>
