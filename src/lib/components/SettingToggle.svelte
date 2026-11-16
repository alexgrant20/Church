<script lang="ts">
	import { enhance } from '$app/forms';
	import { toast } from 'svelte-sonner';
	import { m } from '$lib/paraglide/messages';

	let {
		name,
		label,
		checked,
		action
	}: { name: string; label: string; checked: boolean; action: string } = $props();

	// Follows the server value after a reload, and the user's click in between.
	let on = $derived(checked);
	let form: HTMLFormElement;
</script>

<form
	bind:this={form}
	method="POST"
	{action}
	use:enhance={({ formData }) => {
		// Set here, not via a bound hidden input: the DOM may not have updated yet on submit.
		formData.set('value', String(on));
		return async ({ result }) => {
			if (result.type === 'success') {
				toast.success(m.settings_saved());
			} else {
				on = !on;
				toast.error(m.settings_save_failed());
			}
		};
	}}
>
	<input type="hidden" name="key" value={name} />
	<label class="flex min-h-10 cursor-pointer items-center justify-between gap-4">
		<span>{label}</span>
		<input
			type="checkbox"
			role="switch"
			class="size-5 accent-(--brand)"
			bind:checked={on}
			onchange={() => form.requestSubmit()}
		/>
	</label>
</form>
