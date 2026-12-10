<script lang="ts">
	import type { BookingDetail } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';

	let { attendees }: { attendees: BookingDetail['attendees'] } = $props();
</script>

<ul class="grid gap-1">
	{#each attendees as attendee, index (attendee.id)}
		<li>{attendee.name ?? m.booking_guest_person({ number: index + 1 })}</li>
	{/each}
</ul>
