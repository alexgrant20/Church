<script lang="ts">
	import type { BookingStatus } from '@grii/shared';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { serviceDay } from '$lib/components/service-format';
	import { formatClock } from '$lib/utils/locale';
	import { listMyBookings } from './booking-api';

	const groups = $derived([
		{ key: 'upcoming', label: m.booking_upcoming() },
		{ key: 'past', label: m.booking_past() }
	] as const);
	const status: Record<BookingStatus, () => string> = {
		pending: m.booking_waiting_payment,
		waitlisted: m.booking_waitlisted,
		confirmed: m.booking_confirmed,
		expired: m.booking_expired,
		cancelled: m.booking_cancelled
	};
</script>

<div class="grid gap-5">
	<h1 class="text-2xl font-semibold">{m.my_bookings()}</h1>
	{#each groups as group (group.key)}
		<section aria-label={group.label} class="grid gap-3">
			<h2 class="font-semibold">{group.label}</h2>
			<InfiniteList
				load={(cursor) => listMyBookings(group.key, cursor)}
				resetKey={group.key}
				key={({ id }) => id}
				errorText={m.load_bookings_error()}
			>
				{#snippet row(booking)}
					<TextLink
						href={'/bookings/' + booking.id}
						class="hover:bg-raised border-border grid min-h-12 gap-1 rounded-xl border p-3 no-underline"
					>
						<span class="font-semibold">{booking.eventTitle}</span>
						<span>{booking.sessionName}</span>
						<span class="text-muted tabular-nums"
							>{m.event_date_time({
								day: serviceDay(booking.sessionStartsAt, booking.timezone),
								time: formatClock(booking.sessionStartsAt, booking.timezone)
							})}</span
						>
						<span>{status[booking.status]()}</span>
					</TextLink>
				{/snippet}
				{#snippet empty()}<EmptyState text={m.booking_empty()} />{/snippet}
			</InfiniteList>
		</section>
	{/each}
</div>
