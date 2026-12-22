<script lang="ts">
	import { formatMoney, type BookingDetail } from '@grii/shared';
	import QrCode from '$lib/features/registrations/QrCode.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { serviceClock, serviceDay } from '$lib/components/service-format';
	import AttendeeList from './AttendeeList.svelte';

	let { booking }: { booking: BookingDetail } = $props();
</script>

<section
	class="border-border grid min-w-0 gap-4 rounded-xl border p-4"
	aria-label={m.booking_ticket_code()}
>
	<div class="grid gap-1">
		<p role="status" class="font-semibold">
			{booking.paid > 0 && !booking.due ? m.booking_paid() : m.booking_confirmed()}
		</p>
		<p>{booking.sessionName}</p>
		<p class="text-muted tabular-nums">
			{m.event_date_time({
				day: serviceDay(booking.sessionStartsAt, booking.timezone),
				time: serviceClock(booking.sessionStartsAt, booking.timezone)
			})}
		</p>
	</div>
	<div class="grid min-w-0 justify-items-center gap-2 text-center">
		<QrCode text={booking.ticketCode} label={m.booking_qr_code()} />
		<p>{m.booking_ticket_code()}</p>
		<p class="font-mono text-xl font-semibold">{booking.ticketCode}</p>
	</div>
	<div class="grid gap-1">
		<h2 class="font-semibold">{m.booking_attendees()}</h2>
		<AttendeeList attendees={booking.attendees} />
	</div>
	{#if booking.paid > 0}<p class="tabular-nums">
			{booking.due
				? m.staff_booking_paid_amount({ amount: formatMoney(booking.paid, booking.currency) })
				: formatMoney(booking.paid, booking.currency)}
		</p>{/if}
	{#if booking.due}<p class="font-semibold tabular-nums">
			{m.booking_amount_due({ total: formatMoney(booking.due, booking.currency) })}
		</p>{/if}
</section>
