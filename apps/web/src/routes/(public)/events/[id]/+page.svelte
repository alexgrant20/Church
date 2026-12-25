<script lang="ts">
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import EventPage from '$lib/features/events/EventPage.svelte';
	import { getEvent } from '$lib/features/events/public-events';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let request = $derived(getEvent(page.params.id!));
</script>

<svelte:head><title>{m.nav_events()}</title></svelte:head>
<PublicSession>
	{#snippet children(actor)}
		<MemberShell title={m.nav_events()} signedIn={!!actor}>
			{#await request}
				<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />
			{:then event}
				<EventPage {event} signedIn={!!actor} />
			{:catch error}
				{#if error instanceof ApiError && (error.status === 404 || error.status === 400)}
					<BlockError text={m.event_not_found()} />
				{:else}
					<BlockError
						text={m.load_event_error()}
						onretry={() => (request = getEvent(page.params.id!))}
					/>
				{/if}
			{/await}
		</MemberShell>
	{/snippet}
</PublicSession>
