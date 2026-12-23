<script lang="ts">
	import { formatMoney } from '@grii/shared';
	import { call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { bookingAction, type StaffBookingDetail } from './staff-bookings';
	import BookingReasonDialog from './BookingReasonDialog.svelte';

	let {
		booking,
		open = $bindable(false),
		changed
	}: {
		booking: StaffBookingDetail;
		open?: boolean;
		changed: () => void;
	} = $props();
	async function cancel(reason: string) {
		await call(bookingAction(booking.id).cancel.post({ reason }));
		changed();
	}
</script>

<BookingReasonDialog
	bind:open
	title={m.staff_booking_cancel_title({ code: booking.ticketCode })}
	description={booking.paid > 0
		? m.staff_booking_cancel_paid({ amount: formatMoney(booking.paid, booking.currency) })
		: undefined}
	destructive
	dismiss={m.staff_booking_cancel_keep()}
	label={m.booking_cancel()}
	run={cancel}
/>
