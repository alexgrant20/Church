<script lang="ts">
	import { formatMoney, type Currency } from '@grii/shared';
	import { z } from 'zod';
	import { call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { formatHistoryDate } from '$lib/utils/format';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { bookingEndpoint } from './staff-bookings';

	let {
		id,
		eventId,
		currency,
		revision
	}: { id: string; eventId: string; currency: Currency; revision: number } = $props();
	const diff = z.object({
		adjustment: z.object({ after: z.number() }).optional(),
		adjustmentReason: z.object({ after: z.string() }).optional()
	});
	async function load(cursor: string | null) {
		const page = await call(
			bookingEndpoint(eventId, id).adjustments.get({ query: { cursor: cursor ?? undefined } })
		);
		return {
			...page,
			items: page.items.map((item) => ({ ...item, change: diff.safeParse(item.diff).data }))
		};
	}
</script>

<section class="grid gap-2">
	<h3 class="font-semibold">{m.staff_booking_adjustments()}</h3>
	<InfiniteList
		{load}
		key={(item) => item.id}
		resetKey={revision}
		errorText={m.load_history_error()}
	>
		{#snippet list(rows)}<ol class="divide-rule m-0 list-none divide-y p-0">
				{@render rows()}
			</ol>{/snippet}
		{#snippet row(item)}
			<li class="grid gap-1 py-2 break-words">
				<p class="text-muted">{formatHistoryDate(new Date(item.createdAt))}</p>
				{#if item.change?.adjustment}<p class="tabular-nums">
						{formatMoney(item.change.adjustment.after, currency)}
					</p>{/if}
				{#if item.change?.adjustmentReason}<p>{item.change.adjustmentReason.after}</p>{/if}
			</li>
		{/snippet}
		{#snippet empty()}<p class="text-muted">{m.staff_booking_no_adjustments()}</p>{/snippet}
	</InfiniteList>
</section>
