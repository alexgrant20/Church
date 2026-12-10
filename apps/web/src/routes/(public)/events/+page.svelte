<script lang="ts">
	import TextLink from '$lib/components/TextLink.svelte';
	import EventList from '$lib/features/events/EventList.svelte';
	import ChurchScreen from '$lib/features/worship/ChurchScreen.svelte';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.nav_events()}</title></svelte:head>
<PublicSession>
	{#snippet children(actor)}
		<ChurchScreen {actor}>
			{#snippet children(code)}
				<div class="grid gap-5">
					<h1 class="text-2xl font-semibold">{m.nav_events()}</h1>
					{#if actor}<TextLink href="/bookings" class="inline-flex min-h-12 w-fit items-center"
							>{m.my_bookings()}</TextLink
						>{/if}
					{#if code}<EventList {code} />{/if}
				</div>
			{/snippet}
		</ChurchScreen>
	{/snippet}
</PublicSession>
