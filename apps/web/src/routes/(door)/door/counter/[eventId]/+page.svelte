<script lang="ts">
	import { page } from '$app/state';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import CounterBooking from '$lib/features/booking/CounterBooking.svelte';
	import { getCounterEvent } from '$lib/features/booking/counter-api';
	import { m } from '$lib/paraglide/messages.js';

	let revision = $state(0);
	const pending = $derived.by(() => {
		void revision;
		return getCounterEvent(page.params.eventId ?? '');
	});
</script>

<svelte:head><title>{m.counter_title()}</title></svelte:head>
{#await pending}<SkeletonRows rows={3} columns={['1fr']} />
{:then event}
	{@const sessionId = page.url.searchParams.get('sessionId') ?? undefined}
	{#key event.id + sessionId}<CounterBooking {event} {sessionId} />{/key}
{:catch}<BlockError text={m.load_event_error()} onretry={() => revision++} />{/await}
