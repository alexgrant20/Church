<script lang="ts">
	import { formatMoney, type EventDetail } from '@grii/shared';
	import MarkdownView from '$lib/components/MarkdownView.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { serviceDay, sessionTime } from '$lib/components/service-format';

	let { event, signedIn }: { event: EventDetail; signedIn: boolean } = $props();

	function ageRange({ minAge, maxAge }: EventDetail['ticketTypes'][number]) {
		if (minAge !== null && maxAge !== null)
			return m.event_ages_between({ min: minAge, max: maxAge });
		if (minAge !== null) return m.event_age_from({ min: minAge });
		if (maxAge !== null) return m.event_age_through({ max: maxAge });
		return null;
	}
	const action = [buttonVariants({}), 'min-h-14! w-full! no-underline'];
</script>

<article class="grid min-w-0 gap-5">
	<header class="grid gap-2">
		<h1 class="text-2xl font-semibold">{event.title}</h1>
		<p>{event.location}</p>
		{#if event.audience === 'members'}<p>{m.event_members_only()}</p>{/if}
		{#if event.coverUrl}<img
				src={event.coverUrl.replace('size=thumb', 'size=full')}
				alt=""
				class="aspect-video w-full rounded-xl object-cover"
			/>{/if}
	</header>
	<MarkdownView value={event.description} />
	<section class="grid gap-2">
		<h2 class="font-semibold">{m.event_sessions()}</h2>
		<ul class="divide-rule border-rule m-0 grid w-full list-none divide-y border-y p-0">
			{#each event.sessions as session (session.id)}
				<li class="grid w-full min-w-0 gap-1 py-3">
					<span class="font-medium">{session.name}</span>
					<span class="tabular-nums"
						>{sessionTime(session.startsAt, session.endsAt, event.timezone)}</span
					>
					{#if session.location}<span>{session.location}</span>{/if}
					{#if session.placesLeft !== null}
						<span class="text-muted"
							>{m.event_places_left({
								count: new Intl.NumberFormat(getLocale()).format(session.placesLeft)
							})}</span
						>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
	<section class="grid gap-2">
		<h2 class="font-semibold">{m.event_tickets()}</h2>
		<ul class="divide-rule border-rule m-0 grid w-full list-none divide-y border-y p-0">
			{#each event.ticketTypes as ticket (ticket.id)}
				<li class="grid w-full min-w-0 gap-1 py-3">
					<span class="font-medium">{ticket.name}</span>
					<span class="tabular-nums"
						>{ticket.price === 0 ? m.event_free() : formatMoney(ticket.price, event.currency)}</span
					>
					{#if ticket.earlyUntil && ticket.regularPrice && ticket.price !== ticket.regularPrice}
						<span class="text-muted"
							>{m.event_early_until({
								date: serviceDay(ticket.earlyUntil, event.timezone),
								price: formatMoney(ticket.regularPrice, event.currency)
							})}</span
						>
					{/if}
					{#if ageRange(ticket)}<span class="text-muted">{ageRange(ticket)}</span>{/if}
				</li>
			{/each}
		</ul>
	</section>
	{#if !event.bookingOpen}
		<p>{m.event_booking_closed()}</p>
	{:else if event.audience === 'members' && !signedIn}
		<TextLink href="/login" class={action}>{m.event_sign_in_to_book()}</TextLink>
	{:else if !event.onlinePayment && event.ticketTypes.every((ticket) => ticket.price > 0)}
		{#if event.counterInstructions}<MarkdownView value={event.counterInstructions} />
		{:else}<p>{m.event_book_at_counter()}</p>{/if}
	{:else}
		{#if event.full}<p>{m.event_full_waitlist()}</p>{/if}
		<TextLink href={'/events/' + event.id + '/book'} class={action}
			>{event.full ? m.booking_join_waitlist() : m.event_book()}</TextLink
		>
	{/if}
</article>
