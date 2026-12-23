<script lang="ts">
	import { recordPaymentInput, toMinor } from '@grii/shared';
	import { ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import { Button } from '$lib/components/ui/button';
	import { bookingAction, type StaffBookingDetail } from './staff-bookings';
	import { moneyInput } from '$lib/utils/money';
	import { counterMethodsFor } from '../booking/payment-methods';

	let {
		booking,
		open = $bindable(false),
		changed
	}: {
		booking: StaffBookingDetail;
		open?: boolean;
		changed: () => void;
	} = $props();
	let method = $state('cash');
	let amount = $state('');
	let note = $state('');
	let busy = $state(false);
	let failure = $state('');
	let errors = $state<FieldErrors>({});
	let form = $state<HTMLFormElement>();
	const methods = $derived(counterMethodsFor(true));
	$effect(() => {
		if (!open) return;
		method = 'cash';
		amount = moneyInput(booking.due, booking.currency);
		note = '';
		errors = {};
		failure = '';
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		failure = '';
		errors = {};
		const input = recordPaymentInput.safeParse({
			method,
			amount: toMinor(amount, booking.currency),
			note: note.trim() || undefined
		});
		if (!input.success) {
			errors = issueFields(input.error);
			if (form) await focusFirstInvalid(form);
			return;
		}
		busy = true;
		try {
			await call(bookingAction(booking.id).payments.post(input.data));
			open = false;
			changed();
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			busy = false;
			if (form && Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}
</script>

<StaffSheet bind:open title={m.staff_booking_record()}>
	{#if open}
		<form bind:this={form} onsubmit={submit} class="grid gap-3">
			<ChoiceField
				label={m.staff_booking_method()}
				options={methods}
				bind:value={method}
				error={errors.method}
				disabled={busy}
			/>
			<TextField
				label={m.staff_booking_amount()}
				bind:value={amount}
				error={errors.amount}
				disabled={busy}
			/>
			<TextField
				label={m.staff_booking_note()}
				bind:value={note}
				error={errors.note}
				disabled={busy}
			/>
			{#if failure}<p role="alert" class="text-negative">{failure}</p>{/if}
			<div><Button type="submit" loading={busy}>{m.staff_booking_record()}</Button></div>
		</form>
	{/if}
</StaffSheet>
