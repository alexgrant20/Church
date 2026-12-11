<script lang="ts">
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { counterMethodsFor } from './payment-methods';

	let {
		amount = $bindable(''),
		method = $bindable('cash'),
		allowTransfer,
		error,
		methodError,
		busy
	}: {
		amount?: string;
		method?: string;
		allowTransfer: boolean;
		error?: string;
		methodError?: string;
		busy: boolean;
	} = $props();
	const options = $derived(counterMethodsFor(allowTransfer));
</script>

<div class="grid gap-3">
	<ChoiceField
		density="member"
		label={m.staff_booking_method()}
		{options}
		bind:value={method}
		disabled={busy}
		error={methodError}
	/>
	<TextField
		label={m.staff_booking_amount()}
		inputmode="decimal"
		bind:value={amount}
		disabled={busy}
		{error}
	/>
</div>
