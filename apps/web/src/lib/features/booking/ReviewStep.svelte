<script lang="ts">
	import { formatMoney, type BookingQuote, type EventDetail } from '@grii/shared';
	import { sessionTime } from '$lib/components/service-format';
	import { m } from '$lib/paraglide/messages.js';
	import type { Draft } from './booking';
	import { personLabel } from './person-label';

	let { event, draft, quote }: { event: EventDetail; draft: Draft; quote: BookingQuote } = $props();
	const session = $derived(event.sessions.find(({ id }) => id === draft.sessionId));
	const money = (price: number) =>
		price === 0 ? m.event_free() : formatMoney(price, event.currency);
</script>

{#if session}
	<div>
		<p class="font-semibold">{session.name}</p>
		<p class="text-muted tabular-nums">
			{sessionTime(session.startsAt, session.endsAt, event.timezone)}
		</p>
	</div>
{/if}
<ul class="divide-rule border-rule m-0 grid list-none divide-y border-y p-0">
	{#each quote.lines as line (line.index)}
		<li class="grid gap-1 py-3">
			<span class="font-semibold">{personLabel(draft.people[line.index], line.index)}</span>
			<span
				>{m.booking_review_line({
					ticket: event.ticketTypes.find(({ id }) => id === line.ticketTypeId)!.name,
					price: money(line.price)
				})}</span
			>
			{#each line.addOns as extra (extra.addOnId)}
				<span
					>{m.booking_review_line({
						ticket: event.addOns.find(({ id }) => id === extra.addOnId)!.name,
						price: money(extra.price)
					})}</span
				>
				{#if extra.choice}<span>{extra.choice}</span>{/if}
			{/each}
		</li>
	{/each}
</ul>
<p class="flex flex-wrap justify-between gap-2 font-semibold">
	<span>{m.booking_total()}</span><span class="tabular-nums">{money(quote.total)}</span>
</p>
