<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ApiError } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import type { FieldErrors } from '$lib/utils/form';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Alert from '$lib/components/ui/alert-dialog';

	let {
		open = $bindable(false),
		title,
		description,
		label,
		dismiss = m.cancel(),
		run,
		fields,
		destructive = false,
		invalid = false
	}: {
		open?: boolean;
		title: string;
		description?: string;
		label: string;
		dismiss?: string;
		run: (reason: string) => Promise<void>;
		fields?: Snippet<[FieldErrors]>;
		destructive?: boolean;
		invalid?: boolean;
	} = $props();
	let busy = $state(false);
	let reason = $state('');
	let errors = $state<FieldErrors>({});
	let failure = $state('');
	$effect(() => {
		if (!open) {
			reason = '';
			failure = '';
			errors = {};
		}
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !reason.trim() || invalid) return;
		busy = true;
		errors = {};
		failure = '';
		try {
			await run(reason.trim());
			open = false;
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			busy = false;
		}
	}
</script>

<Alert.Root bind:open>
	<Alert.Content escapeKeydownBehavior={busy ? 'ignore' : 'close'}>
		<Alert.Title>{title}</Alert.Title>
		{#if description}<Alert.Description>{description}</Alert.Description>{/if}
		<form onsubmit={submit} class="grid gap-3">
			<fieldset disabled={busy} class="grid min-w-0 gap-3">
				{@render fields?.(errors)}
				<TextField label={m.reason()} bind:value={reason} error={errors.reason ?? errors.note} />
			</fieldset>
			{#if failure}<p role="alert" class="text-negative">{failure}</p>{/if}
			<Alert.Footer>
				<Alert.Cancel disabled={busy}>{dismiss}</Alert.Cancel>
				<Button
					type="submit"
					variant={destructive ? 'danger-outline' : 'secondary'}
					loading={busy}
					disabled={!reason.trim() || invalid}>{label}</Button
				>
			</Alert.Footer>
		</form>
	</Alert.Content>
</Alert.Root>
