<script lang="ts">
	import type { StaffBookingRow } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { session } from '$lib/api/session.svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import BookingDetail from './BookingDetail.svelte';
	import BookingRow from './BookingRow.svelte';
	import type { StaffEvent } from './setup-api';
	import { bookingLabels, loadBookings, type BookingCounts, type Filter } from './staff-bookings';

	let { event }: { event: StaffEvent } = $props();
	const editable = $derived(canManageBranch(session.actor?.roles ?? [], event.branchId));
	const numbers = $derived(new Intl.NumberFormat(getLocale()));
	const filters = Object.keys(bookingLabels) as Filter[];
	let filter = $state<Filter>('all');
	let counts = $state<BookingCounts>();
	let text = $state('');
	let search = $state('');
	let revision = $state(0);
	let selected = $state<StaffBookingRow>();
	let detailOpen = $state(false);
	const reset = $derived([event.id, filter, search, revision]);
	$effect(() => {
		const next = text.trim();
		const timer = setTimeout(() => (search = next), 250);
		return () => clearTimeout(timer);
	});

	async function load(cursor: string | null) {
		const started = reset;
		const result = await loadBookings(event.id, cursor, filter, search);
		if (reset === started) counts = result.counts;
		return result;
	}
</script>

<div class="grid gap-3">
	<div
		role="group"
		aria-label={m.staff_booking_filter()}
		class="-mx-1 flex gap-2 overflow-x-auto p-1 sm:flex-wrap"
	>
		{#each filters as key (key)}
			<Button
				variant="secondary"
				class={['shrink-0 whitespace-nowrap', filter === key && 'bg-active!']}
				aria-pressed={filter === key}
				onclick={() => (filter = key)}
			>
				{counts
					? m.staff_booking_filter_count({
							filter: bookingLabels[key](),
							count: numbers.format(counts[key])
						})
					: bookingLabels[key]()}
			</Button>
		{/each}
	</div>
	<div class="max-w-72">
		<TextField type="search" label={m.staff_booking_search()} bind:value={text} />
	</div>
	<InfiniteList {load} key={(row) => row.id} resetKey={reset} errorText={m.load_booking_error()}>
		{#snippet list(rows)}
			<table class="block w-full table-auto min-[1100px]:table" aria-label={m.setup_bookings()}>
				<thead class="text-muted sr-only text-left text-xs min-[1100px]:not-sr-only">
					<tr class="border-rule border-b *:px-2">
						<th scope="col" class="pl-0! font-normal">{m.booking_ticket_code()}</th>
						<th scope="col" class="font-normal">{m.staff_booker()}</th>
						<th scope="col" class="text-right font-normal">{m.staff_booking_people()}</th>
						<th scope="col" class="text-right font-normal">{m.booking_total()}</th>
						<th scope="col" class="text-right font-normal">{m.booking_paid()}</th>
						<th scope="col" class="font-normal">{m.setup_status()}</th>
						<th scope="col" class="font-normal">{m.staff_booking_channel()}</th>
						<th scope="col" class="text-right font-normal">{m.staff_booking_checked()}</th>
					</tr>
				</thead>
				<tbody class="block min-[1100px]:table-row-group">{@render rows()}</tbody>
			</table>
		{/snippet}
		{#snippet row(item)}
			<BookingRow
				{item}
				open={() => {
					selected = item;
					detailOpen = true;
				}}
			/>
		{/snippet}
		{#snippet empty()}<EmptyState text={m.booking_empty()} />{/snippet}
	</InfiniteList>
</div>

{#if selected}
	{#key selected.id}<BookingDetail
			eventId={event.id}
			{selected}
			{editable}
			bind:open={detailOpen}
			changed={() => revision++}
		/>{/key}
{/if}
