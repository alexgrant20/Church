<script lang="ts">
	import { api, ApiError, call } from '$lib/api/api';
	import { fieldError } from '$lib/utils/field-error';
	import { m } from '$lib/paraglide/messages.js';
	import * as Table from '../../components/ui/table';
	import { Button } from '../../components/ui/button';
	import { toast } from '../../components/ui/sonner';
	import DeclineDialog from './DeclineDialog.svelte';
	import type { LoginRequest } from './registrations';

	let {
		item,
		phone,
		ondone,
		onstale
	}: {
		item: LoginRequest;
		phone: boolean;
		ondone: (id: string) => void;
		onstale: () => void;
	} = $props();
	let busy = $state(false);
	let declining = $state(false);
	const request = $derived(api['login-requests']({ id: item.id }));

	function failure(cause: unknown) {
		return cause instanceof ApiError && cause.code !== 'error_invalid'
			? fieldError(cause.fields?.email ?? cause.code)
			: m.decide_error();
	}

	// Someone else may have decided it already, or given the person an email.
	const stale = (cause: unknown) => cause instanceof ApiError && cause.status === 409;

	async function approve() {
		if (busy) return;
		busy = true;
		try {
			await call(request.approve.post());
			toast.success(m.login_request_approved());
			ondone(item.id);
		} catch (cause) {
			toast.error(failure(cause));
			if (stale(cause)) onstale();
		} finally {
			busy = false;
		}
	}

	async function decline(reason: string) {
		try {
			await call(request.decline.post({ reason }));
		} catch (cause) {
			if (!stale(cause)) return failure(cause);
			toast.error(failure(cause));
			return onstale();
		}
		toast.success(m.login_request_declined());
		ondone(item.id);
	}
</script>

<Table.Row>
	<Table.Cell class="py-1">
		<span class="block truncate font-medium">{item.fullName}</span>
		<small class="block font-mono tabular-nums">{item.memberId}</small>
		{#if phone}<small class="block wrap-anywhere">{item.email}</small>{/if}
	</Table.Cell>
	{#if !phone}<Table.Cell class="wrap-anywhere">{item.email}</Table.Cell>{/if}
	<Table.Cell>
		<div class="flex flex-wrap justify-end gap-2">
			<Button loading={busy} disabled={busy} onclick={approve}>{m.approve()}</Button>
			<Button variant="secondary" disabled={busy} onclick={() => (declining = true)}
				>{m.decline()}</Button
			>
		</div>
	</Table.Cell>
</Table.Row>
<DeclineDialog
	bind:open={declining}
	title={m.confirm_decline_login({ name: item.fullName })}
	action={m.decline_login_request()}
	ondecline={decline}
/>
