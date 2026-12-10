<script lang="ts">
	import EmptyState from '$lib/components/EmptyState.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import HomeBlock from '$lib/features/worship/HomeBlock.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import EventCard from './EventCard.svelte';
	import { getEvents } from './public-events';

	let { code }: { code: string } = $props();
	const load = () => getEvents(code, null, 3);
	const request = $derived(getEvents(code, null, 3));
</script>

<HomeBlock title={m.upcoming_events()} {request} {load} errorText={m.load_events_error()}>
	{#snippet action()}
		<TextLink href="/events" class="inline-flex min-h-12 items-center">{m.event_see_all()}</TextLink
		>
	{/snippet}
	{#snippet children({ items })}
		{#each items as event (event.id)}
			<EventCard {event} compact />
		{:else}
			<EmptyState text={m.no_upcoming_events()} />
		{/each}
	{/snippet}
</HomeBlock>
