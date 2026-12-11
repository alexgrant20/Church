<script lang="ts">
	import type { Snippet } from 'svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { bookingLabels, bookingTones } from '$lib/features/event-setup/staff-bookings';
	import { m } from '$lib/paraglide/messages.js';
	import type { DoorAttendee, DoorTicket } from './event-door-api';

	let {
		ticket,
		attendee,
		action
	}: {
		ticket: DoorTicket;
		attendee: Snippet<[DoorAttendee, boolean]>;
		action: Snippet;
	} = $props();
	const confirmed = $derived(ticket.status === 'confirmed');
</script>

<section class="border-border grid rounded-lg border p-3" aria-label={m.booking_attendees()}>
	<div>
		<StatusPill tone={bookingTones[ticket.status]} label={bookingLabels[ticket.status]()} />
	</div>
	<ul class="divide-rule m-0 list-none divide-y p-0">
		{#each ticket.people as person (person.bookingPersonId)}
			{@render attendee(person, confirmed)}
		{/each}
	</ul>
	{#if confirmed}{@render action()}{/if}
</section>
