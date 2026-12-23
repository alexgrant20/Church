<script lang="ts">
	import { formatMoney, type StaffBookingRow } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { bookingLabels, bookingTones } from './staff-bookings';

	let { item, open }: { item: StaffBookingRow; open: () => void } = $props();
	const numbers = $derived(new Intl.NumberFormat(getLocale()));
</script>

{#snippet label(text: string)}<span class="text-muted min-[1100px]:hidden">{text + ' '}</span
	>{/snippet}

<!-- Below 1100px each booking is a small block, because eight columns do not fit. -->
<tr
	class="border-rule grid grid-cols-2 items-center gap-x-3 gap-y-1 border-b py-2 *:border-b-0 *:p-0 min-[1100px]:table-row min-[1100px]:*:border-b min-[1100px]:*:px-2 min-[1100px]:*:py-1 sm:grid-cols-4"
>
	<td class="min-w-0 pl-0!"
		><Button variant="tertiary" class="-ml-3 font-mono whitespace-nowrap" onclick={open}
			>{item.ticketCode}</Button
		></td
	>
	<td class="min-w-0 break-words">{item.bookerName ?? m.missing_value()}</td>
	<td class="tabular-nums min-[1100px]:text-right"
		>{@render label(m.staff_booking_people())}{numbers.format(item.people)}</td
	>
	<td class="whitespace-nowrap tabular-nums min-[1100px]:text-right"
		>{@render label(m.booking_total())}{formatMoney(item.adjustedTotal, item.currency)}</td
	>
	<td class="whitespace-nowrap tabular-nums min-[1100px]:text-right"
		>{@render label(m.booking_paid())}{formatMoney(item.paid, item.currency)}</td
	>
	<td><StatusPill tone={bookingTones[item.status]} label={bookingLabels[item.status]()} /></td>
	<td>{item.channel === 'online' ? m.staff_booking_online() : m.staff_booking_counter()}</td>
	<td class="tabular-nums min-[1100px]:text-right"
		>{@render label(m.staff_booking_checked())}{numbers.format(item.checkedIn)}</td
	>
</tr>
