<script lang="ts">
	import { formatMoney, type EventSummary } from '@grii/shared';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { serviceDay } from '$lib/components/service-format';
	import { formatClock } from '$lib/utils/locale';

	let { event, compact = false }: { event: EventSummary; compact?: boolean } = $props();
</script>

<TextLink
	href={'/events/' + event.id}
	class={[
		'hover:bg-raised grid min-h-12 min-w-0 gap-1 rounded-xl p-3 no-underline',
		compact ? '-mx-3' : 'border-border border'
	]}
>
	{#if event.coverUrl && !compact}
		<img
			src={event.coverUrl}
			alt=""
			loading="lazy"
			class="aspect-video w-full rounded-lg object-cover"
		/>
	{/if}
	<span class="font-semibold">{event.title}</span>
	<span class="text-muted text-[0.9375rem] tabular-nums"
		>{m.event_date_time({
			day: serviceDay(event.firstStartsAt, event.timezone),
			time: formatClock(event.firstStartsAt, event.timezone)
		})}</span
	>
	<span class="text-muted text-[0.9375rem]">{event.location}</span>
	{#if event.priceFrom !== null}
		<span class="tabular-nums"
			>{event.priceFrom === 0
				? m.event_free()
				: m.event_from_price({ price: formatMoney(event.priceFrom, event.currency) })}</span
		>
	{/if}
	{#if event.audience === 'members'}<span>{m.event_members_only()}</span>{/if}
	{#if event.full && event.bookingOpen}<span>{m.event_full_waitlist()}</span>{/if}
</TextLink>
