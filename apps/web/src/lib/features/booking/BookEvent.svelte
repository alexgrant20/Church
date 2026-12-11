<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { EventDetail } from '@grii/shared';
	import TextLink from '$lib/components/TextLink.svelte';
	import { toast } from '$lib/components/ui/sonner';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import EventPage from '$lib/features/events/EventPage.svelte';
	import {
		rememberDraft,
		requestCheckout,
		saveBookingToken,
		type Draft,
		type Mode
	} from './booking';
	import type { createBooking } from './booking-api';
	import BookingSteps from './BookingSteps.svelte';

	let { event, mode }: { event: EventDetail; mode: Exclude<Mode, 'counter'> } = $props();
	let emailNotice = $state('');

	async function onCreated(
		created: Awaited<ReturnType<typeof createBooking>>,
		draft: Draft,
		quotedTotal: number
	) {
		const { bookingId: id, status, accessToken, total, holdMinutes } = created;
		if (status === 'pending' || status === 'waitlisted') rememberDraft(id, event.id, draft);
		if (mode === 'guest' && !accessToken) {
			emailNotice =
				status === 'waitlisted'
					? m.booking_guest_waitlist_email()
					: m.booking_check_email_minutes({ minutes: holdMinutes });
			return;
		}
		if (accessToken) saveBookingToken(id, accessToken);
		const needsPayment = status === 'pending' && total > 0;
		if (needsPayment && quotedTotal === total) requestCheckout(id);
		await goto(resolve('/(public)/bookings/[id]', { id }));
		if (needsPayment && quotedTotal !== total) toast.error(m.booking_price_changed());
	}
</script>

{#if !event.bookingOpen || (mode === 'guest' && event.audience === 'members') || (!event.onlinePayment && event.ticketTypes.every(({ price }) => price > 0))}
	<EventPage {event} signedIn={mode === 'member'} />
{:else}
	<div class="grid gap-4">
		<h1 class="text-2xl font-semibold">{event.title}</h1>
		{#if emailNotice}
			<p role="status">{emailNotice}</p>
			<TextLink
				href={'/events/' + event.id}
				class={[buttonVariants({ variant: 'secondary' }), 'no-underline']}
				>{m.booking_back()}</TextLink
			>
		{:else}
			<BookingSteps {event} {mode} {onCreated} />
		{/if}
	</div>
{/if}
