<script lang="ts">
	import { adjustInput, toMinor } from '@grii/shared';
	import { call, ApiError } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { issueFields } from '$lib/utils/form';
	import TextField from '$lib/components/TextField.svelte';
	import BookingReasonDialog from './BookingReasonDialog.svelte';
	import { bookingAction, type StaffBookingDetail } from './staff-bookings';
	import { moneyInput } from '$lib/utils/money';

	let {
		booking,
		open = $bindable(false),
		changed
	}: {
		booking: StaffBookingDetail;
		open?: boolean;
		changed: () => void;
	} = $props();
	let amount = $state('');
	$effect(() => {
		if (open) amount = moneyInput(booking.adjustment, booking.currency);
	});

	async function adjust(reason: string) {
		const result = adjustInput.safeParse({ amount: toMinor(amount, booking.currency), reason });
		if (!result.success) throw new ApiError(422, 'error_invalid', issueFields(result.error));
		await call(bookingAction(booking.id).adjust.post(result.data));
		changed();
	}
</script>

<BookingReasonDialog
	bind:open
	title={m.staff_booking_adjust_title({ code: booking.ticketCode })}
	label={m.staff_booking_apply_adjustment()}
	run={adjust}
>
	{#snippet fields(errors)}
		<TextField label={m.staff_booking_amount()} bind:value={amount} error={errors.amount} />
	{/snippet}
</BookingReasonDialog>
