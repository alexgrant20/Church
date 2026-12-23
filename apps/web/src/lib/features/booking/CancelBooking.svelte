<script lang="ts">
	import type { BookingDetail } from '@grii/shared';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let { booking, run }: { booking: BookingDetail; run: () => Promise<void> } = $props();
	let open = $state(false);
	const names = $derived(
		new Intl.ListFormat(getLocale()).format(
			booking.attendees.map(
				({ name }, index) => name ?? m.booking_guest_person({ number: index + 1 })
			)
		)
	);
</script>

<Button variant="secondary" onclick={() => (open = true)}>{m.booking_cancel()}</Button>
<ConfirmAction
	bind:open
	title={m.booking_cancel_title({ event: booking.eventTitle })}
	description={names}
	label={m.booking_cancel()}
	dismiss={m.staff_booking_cancel_keep()}
	density="member"
	{run}
/>
