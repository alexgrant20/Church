<script lang="ts">
	import Checkbox from '$lib/components/Checkbox.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import type { FieldErrors } from '$lib/utils/form';
	import type { Guest } from './booking';
	import { trackBookingField } from './booking-fields';

	const track = trackBookingField();

	let {
		guest = $bindable(),
		address,
		errors
	}: { guest: Guest; address: boolean; errors: FieldErrors } = $props();
</script>

<fieldset class="grid gap-3">
	<legend class="mb-2 font-semibold">{m.booking_guest_details()}</legend>
	<div class="contents" {@attach track('guest.name')}>
		<TextField
			label={m.booking_guest_name()}
			bind:value={guest.name}
			error={errors['guest.name']}
		/>
	</div>
	<div class="contents" {@attach track('guest.email')}>
		<TextField label={m.email()} bind:value={guest.email} error={errors['guest.email']} />
	</div>
	<div class="contents" {@attach track('guest.phone')}>
		<TextField label={m.phone()} bind:value={guest.phone} error={errors['guest.phone']} />
	</div>
	{#if address}
		<div class="contents" {@attach track('guest.address')}>
			<TextField label={m.address()} bind:value={guest.address} error={errors['guest.address']} />
		</div>
	{/if}
	<div class="contents" {@attach track('guest.consent')}>
		<Checkbox
			label={m.booking_guest_consent()}
			class="min-h-12"
			bind:checked={guest.consent}
			aria-invalid={!!errors['guest.consent']}
		/>
		{#if errors['guest.consent']}<p class="text-negative" role="alert">
				{fieldError(errors['guest.consent'])}
			</p>{/if}
	</div>
</fieldset>
