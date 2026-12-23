<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { Button } from '../../components/ui/button';
	import { toast } from '../../components/ui/sonner';
	import DeclineDialog from './DeclineDialog.svelte';
	import type { RegistrationDetail } from './registrations';

	let {
		registration,
		name,
		onchanged
	}: { registration: RegistrationDetail; name: string; onchanged: () => void } = $props();
	let busy = $state(false);
	let declining = $state(false);
	const request = $derived(api.registrations({ id: registration.id }));
	const reasons = {
		matches_split: m.reason_matches_split,
		other_branch: m.reason_other_branch,
		identity_mismatch: m.reason_identity_mismatch,
		head_conflict: m.reason_head_conflict
	};
	const head = $derived(
		registration.people.find((p) => p.stored?.householdRelation === 'head')?.stored?.fullName
	);

	function failure(cause: unknown) {
		return cause instanceof ApiError && cause.code !== 'error_invalid'
			? fieldError(cause.code)
			: m.decide_error();
	}

	async function done(message: string) {
		toast.success(message);
		await goto(resolve('/(admin)/registrations'));
	}

	async function approve() {
		if (busy) return;
		busy = true;
		try {
			await call(request.approve.post({ householdId: registration.householdId }));
			await done(m.registration_approved());
		} catch (cause) {
			toast.error(failure(cause));
			onchanged();
		} finally {
			busy = false;
		}
	}

	async function decline(reason: string) {
		try {
			await call(request.decline.post({ reason }));
		} catch (cause) {
			if (cause instanceof ApiError && cause.status === 409) {
				toast.error(failure(cause));
				onchanged();
				return;
			}
			return failure(cause);
		}
		await done(m.registration_declined());
	}
</script>

<div
	class="border-border bg-surface sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-end gap-3 border-t py-3"
>
	{#if !registration.approvable && registration.reason}
		<p class="text-muted mr-auto min-w-0 wrap-anywhere">{reasons[registration.reason]()}</p>
	{:else if registration.householdId}
		<p class="text-muted mr-auto min-w-0 wrap-anywhere">
			{#if head}{m.adds_to_household_of({ name: head })}{/if}
			{#if registration.kind === 'household'}{m.adds_to_household_warning()}{/if}
		</p>
	{/if}
	<Button variant="secondary" disabled={busy} onclick={() => (declining = true)}
		>{m.decline()}</Button
	>
	{#if registration.approvable}
		<Button loading={busy} disabled={busy} onclick={approve}
			>{registration.householdId ? m.add_to_this_family() : m.approve()}</Button
		>
	{/if}
</div>
<DeclineDialog
	bind:open={declining}
	title={m.confirm_decline_registration({ name })}
	action={m.decline_registration()}
	ondecline={decline}
/>
