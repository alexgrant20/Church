<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { ApiError, call } from '$lib/api/api';
	import { fieldError } from '$lib/utils/field-error';
	import type { FieldErrors } from '$lib/utils/form';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import { Button } from '$lib/components/ui/button';
	import { eventApi, type StaffEvent } from './setup-api';

	let {
		event,
		errors = $bindable({}),
		saved,
		removed
	}: {
		event: StaffEvent;
		errors?: FieldErrors;
		saved: () => void;
		removed: () => void | Promise<void>;
	} = $props();
	let busy = $state(false);
	let removing = $state(false);
	let unpublishing = $state(false);
	let failure = $state('');
	const published = $derived(event.status === 'published');

	async function change(action: 'publish' | 'unpublish' | 'remove') {
		failure = '';
		if (Object.keys(errors).length) errors = {};
		busy = true;
		try {
			const endpoint = eventApi(event.id);
			if (action === 'remove') {
				await call(endpoint.delete());
				await removed();
			} else {
				await call(endpoint[action].post());
				saved();
			}
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
			if (action !== 'publish') throw error;
			requestAnimationFrame(() =>
				document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
			);
		} finally {
			busy = false;
		}
	}
</script>

<div class="border-border bg-surface grid gap-2 border-t pt-4">
	{#if !published && (!event.sessions.length || !event.ticketTypes.length)}
		<ul class="text-muted">
			{#if !event.sessions.length}<li>{m.error_needs_session()}</li>{/if}
			{#if !event.ticketTypes.length}<li>{m.error_needs_ticket_type()}</li>{/if}
		</ul>
	{/if}
	{#if failure && !removing && !unpublishing}<p class="text-negative" role="alert">
			{failure}
		</p>{/if}
	<div class="flex flex-wrap gap-2">
		{#if published}
			<Button
				variant="secondary"
				onclick={() => {
					failure = '';
					unpublishing = true;
				}}>{m.setup_unpublish()}</Button
			>
		{:else}
			<Button
				onclick={() => change('publish')}
				loading={busy}
				disabled={!event.sessions.length || !event.ticketTypes.length}>{m.setup_publish()}</Button
			>
		{/if}
		<Button
			variant="danger-outline"
			onclick={() => {
				failure = '';
				removing = true;
			}}>{m.setup_remove()}</Button
		>
	</div>
</div>
<ConfirmAction
	bind:open={unpublishing}
	title={m.setup_unpublish_title({ event: event.title })}
	label={m.setup_unpublish()}
	run={() => change('unpublish')}
	errorText={failure}
/>
<ConfirmAction
	bind:open={removing}
	title={m.setup_remove_title({ event: event.title })}
	label={m.setup_remove()}
	run={() => change('remove')}
	errorText={failure}
/>
