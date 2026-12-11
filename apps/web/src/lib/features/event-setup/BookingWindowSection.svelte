<script lang="ts">
	import TextField from '$lib/components/TextField.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import type { FieldErrors } from '$lib/utils/form';
	import type { EventDraft } from './event-fields';
	let { value = $bindable(), errors }: { value: EventDraft; errors: FieldErrors } = $props();
</script>

<section class="grid gap-3">
	<h2 class="font-semibold">{m.setup_booking_window()}</h2>
	<div class="grid gap-3 sm:grid-cols-2">
		<TextField
			type="datetime-local"
			label={m.setup_booking_opens()}
			bind:value={value.bookingOpensAt}
			error={errors.bookingOpensAt}
		/>
		<TextField
			type="datetime-local"
			label={m.setup_booking_closes()}
			bind:value={value.bookingClosesAt}
			error={errors.bookingClosesAt}
		/>
	</div>
</section>
