<script lang="ts">
	import { formatMoney, refundInput, type StaffBookingRow } from '@grii/shared';
	import { ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { issueFields } from '$lib/utils/form';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import AdjustDialog from './AdjustDialog.svelte';
	import BookingAdjustments from './BookingAdjustments.svelte';
	import BookingLineItems from './BookingLineItems.svelte';
	import BookingReasonDialog from './BookingReasonDialog.svelte';
	import CancelDialog from './CancelDialog.svelte';
	import RecordPaymentDialog from './RecordPaymentDialog.svelte';
	import {
		bookingAction,
		bookingLabels,
		bookingTones,
		loadStaffBooking,
		type StaffBookingDetail
	} from './staff-bookings';

	let {
		eventId,
		selected,
		editable,
		changed,
		open = $bindable(false)
	}: {
		eventId: string;
		selected: StaffBookingRow;
		editable: boolean;
		changed: () => void;
		open?: boolean;
	} = $props();
	let booking = $state<StaffBookingDetail>();
	let revision = $state(0);
	let failed = $state(false);
	let adjusting = $state(false);
	let cancelling = $state(false);
	let paying = $state(false);
	let refunding = $state(false);

	$effect(() => {
		if (!open) return;
		void revision;
		let active = true;
		failed = false;
		loadStaffBooking(eventId, selected.id)
			.then((result) => {
				if (active) booking = result;
			})
			.catch(() => {
				if (active) failed = true;
			});
		return () => {
			active = false;
		};
	});

	function refresh() {
		revision++;
		changed();
	}

	async function markRefunded(reason: string) {
		const result = refundInput.safeParse({ note: reason });
		if (!result.success) throw new ApiError(422, 'error_invalid', issueFields(result.error));
		await call(bookingAction(selected.id).refunded.post(result.data));
		refresh();
	}
</script>

<StaffSheet bind:open title={selected.ticketCode} description={selected.bookerName ?? undefined}>
	{#if failed}<BlockError text={m.load_booking_error()} onretry={() => revision++} />{/if}
	{#if booking}
		<div class="grid gap-4">
			<div class="grid gap-1">
				<div class="flex flex-wrap items-center gap-2">
					<StatusPill tone={bookingTones[booking.status]} label={bookingLabels[booking.status]()} />
					{#if booking.refundDue}<StatusPill tone="warning" label={m.staff_booking_refund()} />{/if}
				</div>
				<p>{booking.sessionName}</p>
				<p class="tabular-nums">
					{m.staff_booking_total_amount({
						amount: formatMoney(booking.adjustedTotal, booking.currency)
					})}
				</p>
				<p class="tabular-nums">
					{m.booking_amount_due({ total: formatMoney(booking.due, booking.currency) })}
				</p>
				<p class="tabular-nums">
					{m.staff_booking_paid_amount({ amount: formatMoney(booking.paid, booking.currency) })}
				</p>
				{#if booking.cancelReason}<p class="wrap-anywhere">{booking.cancelReason}</p>{/if}
			</div>
			{#if editable}
				<div class="flex flex-wrap gap-2">
					{#if (booking.status === 'pending' || booking.status === 'confirmed') && booking.due > 0}
						<Button variant="secondary" onclick={() => (paying = true)}
							>{m.staff_booking_record()}</Button
						>
					{/if}
					<Button variant="secondary" onclick={() => (adjusting = true)}
						>{m.staff_booking_adjust()}</Button
					>
					{#if booking.status !== 'cancelled'}
						<Button variant="danger-outline" onclick={() => (cancelling = true)}
							>{m.booking_cancel()}</Button
						>
					{/if}
					{#if booking.refundDue}
						<Button variant="secondary" onclick={() => (refunding = true)}
							>{m.staff_booking_mark_refunded()}</Button
						>
					{/if}
				</div>
				<AdjustDialog {booking} bind:open={adjusting} changed={refresh} />
				<CancelDialog {booking} bind:open={cancelling} changed={refresh} />
				<RecordPaymentDialog {booking} bind:open={paying} changed={refresh} />
				<BookingReasonDialog
					bind:open={refunding}
					title={m.staff_booking_refund_title({ code: booking.ticketCode })}
					label={m.staff_booking_mark_refunded()}
					run={markRefunded}
				/>
			{/if}
			<BookingLineItems {booking} />
			<BookingAdjustments {eventId} id={booking.id} currency={booking.currency} {revision} />
		</div>
	{:else if !failed}
		<SkeletonRows rows={3} columns={['1fr']} />
	{/if}
</StaffSheet>
