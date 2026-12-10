<script lang="ts">
	import type { BookingDetail } from '@grii/shared';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { confirmBooking } from './booking-api';
	import HoldCountdown from './HoldCountdown.svelte';

	let {
		booking,
		token,
		refresh,
		onConfirmed
	}: {
		booking: BookingDetail;
		token: string;
		refresh: () => Promise<void>;
		onConfirmed: (confirmed: BookingDetail) => void;
	} = $props();
	let busy = $state(false);
	let failure = $state('');

	async function confirm() {
		if (busy) return;
		busy = true;
		failure = '';
		try {
			onConfirmed(await confirmBooking(booking.id, token));
		} catch (error) {
			failure = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
			await refresh();
		} finally {
			busy = false;
		}
	}
</script>

<p>{m.booking_needs_confirmation()}</p>
{#if booking.holdUntil}
	<HoldCountdown
		holdUntil={booking.holdUntil}
		serverNow={booking.serverNow}
		onElapsed={refresh}
		confirming
	/>
{/if}
<Button class="min-h-14! w-full!" loading={busy} onclick={confirm}
	>{m.booking_confirm_action()}</Button
>
{#if failure}<BlockError text={failure} />{/if}
