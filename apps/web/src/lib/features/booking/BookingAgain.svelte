<script lang="ts">
	import type { BookingDetail } from '@grii/shared';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { getEvent } from '$lib/features/events/public-events';
	import { m } from '$lib/paraglide/messages.js';
	import { prepareBookAgain } from './booking';

	let { booking }: { booking: BookingDetail } = $props();
	const eventRequest = $derived(getEvent(booking.eventId));
</script>

{#await eventRequest then event}
	{#if event.bookingOpen}
		<TextLink
			href={'/events/' + event.id + '/book'}
			class={[buttonVariants({}), 'min-h-14! w-full! no-underline']}
			onclick={() => prepareBookAgain(booking, event)}>{m.booking_again()}</TextLink
		>
	{/if}
{:catch}
	<!-- A withdrawn event can no longer accept bookings. -->
{/await}
