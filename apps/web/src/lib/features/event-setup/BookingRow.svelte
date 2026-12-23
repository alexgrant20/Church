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

<tr
	class="border-rule grid grid-cols-2 items-center gap-x-2 gap-y-1 border-b py-2 sm:table-row sm:h-12 sm:py-0"
>
	<td class="min-w-0"
		><Button variant="tertiary" class="font-mono" onclick={open}>{item.ticketCode}</Button></td
	>
	<td class="min-w-0 break-words">{item.bookerName ?? m.missing_value()}</td>
	<td class="tabular-nums sm:text-right"
		><span class="sm:hidden">{m.staff_booking_people()} </span>{numbers.format(item.people)}</td
	>
	<td class="tabular-nums sm:text-right"
		><span class="sm:hidden">{m.booking_total()} </span>{formatMoney(
			item.adjustedTotal,
			item.currency
		)}</td
	>
	<td class="tabular-nums sm:text-right"
		><span class="sm:hidden">{m.booking_paid()} </span>{formatMoney(item.paid, item.currency)}</td
	>
	<td class="sm:pl-3"
		><StatusPill tone={bookingTones[item.status]} label={bookingLabels[item.status]()} /></td
	>
	<td>{item.channel === 'online' ? m.staff_booking_online() : m.staff_booking_counter()}</td>
	<td class="tabular-nums sm:text-right"
		><span class="sm:hidden">{m.staff_booking_checked()} </span>{numbers.format(item.checkedIn)}</td
	>
</tr>
