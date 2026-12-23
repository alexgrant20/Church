<script lang="ts">
	import type { BookingDetail } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';

	let { attendees }: { attendees: BookingDetail['attendees'] } = $props();
</script>

<ul class="m-0 grid list-none gap-1 p-0">
	{#each attendees as attendee, index (attendee.id)}
		<li>{attendee.name ?? m.booking_guest_person({ number: index + 1 })}</li>
	{/each}
</ul>
