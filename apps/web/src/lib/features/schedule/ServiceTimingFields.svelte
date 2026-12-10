<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import DateField from '$lib/components/DateField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import type { FieldErrors } from '$lib/utils/form';

	let {
		existing,
		date = $bindable(''),
		startTime = $bindable(''),
		endTime = $bindable(''),
		preCheckIn = $bindable(false),
		closeDate = $bindable(''),
		closeTime = $bindable(''),
		errors
	}: {
		existing: boolean;
		date: string;
		startTime: string;
		endTime: string;
		preCheckIn: boolean;
		closeDate: string;
		closeTime: string;
		errors: FieldErrors;
	} = $props();
</script>

<DateField label={m.service_date()} bind:value={date} error={errors.date} />
<div class="grid grid-cols-2 gap-3">
	<TextField
		type="time"
		label={m.service_start()}
		bind:value={startTime}
		error={errors.startTime}
	/>
	<TextField type="time" label={m.service_end()} bind:value={endTime} error={errors.endTime} />
</div>
{#if existing}
	<Checkbox label={m.pre_check_in()} bind:checked={preCheckIn} />
	{#if preCheckIn}
		<div class="grid gap-3 sm:grid-cols-2">
			<DateField label={m.pre_check_in_close_date()} bind:value={closeDate} />
			<TextField
				type="time"
				label={m.pre_check_in_close_time()}
				bind:value={closeTime}
				error={errors.preCheckInClosesAt}
			/>
		</div>
		<p class="text-muted text-xs">{m.pre_check_in_close_default()}</p>
	{/if}
{/if}
