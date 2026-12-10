<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import EventCard from './EventCard.svelte';
	import { getEvents } from './public-events';

	let { code }: { code: string } = $props();
</script>

<InfiniteList
	load={(cursor) => getEvents(code, cursor)}
	resetKey={code}
	key={(event) => event.id}
	errorText={m.load_events_error()}
	notFoundText={m.page_not_found_message()}
>
	{#snippet row(event)}<EventCard {event} />{/snippet}
	{#snippet empty()}<EmptyState text={m.no_upcoming_events()} />{/snippet}
</InfiniteList>
