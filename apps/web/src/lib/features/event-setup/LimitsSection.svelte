<script lang="ts">
	import TextField from '$lib/components/TextField.svelte';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import type { FieldErrors } from '$lib/utils/form';
	import type { EventDraft } from './event-fields';
	let { value = $bindable(), errors }: { value: EventDraft; errors: FieldErrors } = $props();
</script>

<section class="grid gap-2">
	<h2 class="font-semibold">{m.setup_limits()}</h2>
	<div class="grid gap-3 sm:grid-cols-2">
		<TextField label={m.setup_quota()} bind:value={value.quota} error={errors.quota} />
		<TextField
			label={m.setup_max_people()}
			bind:value={value.maxPeoplePerBooking}
			error={errors.maxPeoplePerBooking}
		/>
	</div>
	<Checkbox label={m.setup_one_booking()} bind:checked={value.oneBookingPerPerson} />
	<Checkbox label={m.setup_names_required()} bind:checked={value.namesRequired} />
	<Checkbox label={m.setup_ask_address()} bind:checked={value.askAddress} />
</section>
