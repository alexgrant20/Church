<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { serviceDay } from '$lib/components/service-format';
	import { listEvents } from './setup-api';

	let { branchId, canManage }: { branchId: string; canManage: boolean } = $props();
	const numbers = $derived(new Intl.NumberFormat(getLocale()));
</script>

<div class="grid gap-3">
	<InfiniteList
		load={(cursor) => listEvents(branchId, cursor)}
		key={(item) => item.id}
		resetKey={branchId}
		errorText={m.load_events_error()}
	>
		{#snippet list(rows)}
			<div
				class="text-muted border-rule hidden grid-cols-[2fr_1fr_1fr_1fr] gap-3 border-b py-2 text-xs sm:grid"
			>
				<span>{m.setup_title()}</span><span>{m.setup_first_date()}</span><span
					>{m.setup_status()}</span
				>
				<span class="text-right">{m.setup_booked_column()}</span>
			</div>
			<ul class="divide-rule m-0 list-none divide-y p-0">{@render rows()}</ul>
		{/snippet}
		{#snippet row(item)}
			<li
				class="grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 sm:grid-cols-[2fr_1fr_1fr_1fr]"
			>
				<a
					class="font-medium break-words underline"
					href={canManage
						? resolve('/(admin)/event-setup/[id]', { id: item.id })
						: resolve('/(admin)/event-setup/[id]/bookings', { id: item.id })}>{item.title}</a
				>
				<span class="text-muted order-3 tabular-nums sm:order-0"
					>{item.firstStartsAt
						? serviceDay(item.firstStartsAt, item.timezone)
						: m.missing_value()}</span
				>
				<div class="order-4 sm:order-0">
					<StatusPill
						tone={item.status === 'published' ? 'positive' : 'neutral'}
						label={item.status === 'published' ? m.service_published() : m.service_draft()}
					/>
				</div>
				<span class="text-right tabular-nums"
					>{m.setup_booked({
						booked: numbers.format(item.heldCount),
						limit: item.quota === null ? m.missing_value() : numbers.format(item.quota)
					})}</span
				>
			</li>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.setup_no_events()} />{/snippet}
	</InfiniteList>
</div>
