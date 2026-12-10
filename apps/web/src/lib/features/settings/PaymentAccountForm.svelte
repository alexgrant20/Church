<script lang="ts">
	import { paymentAccountInput } from '@grii/shared';
	import { untrack } from 'svelte';
	import { api, ApiError, call } from '$lib/api/api';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import Field from '$lib/components/Field.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import type { BranchChoice } from '$lib/api/session.svelte';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import type { PaymentAccount } from './settings';

	let { branch, account }: { branch: BranchChoice | null; account?: PaymentAccount } = $props();
	let saved = $state(untrack(() => account));
	let clientKey = $state(untrack(() => account?.clientKey ?? ''));
	let serverKey = $state('');
	let isProduction = $state(untrack(() => account?.isProduction ?? false));
	let busy = $state(false);
	let failed = $state(false);
	let errors = $state<FieldErrors>({});
	let removing = $state(false);
	const id = $props.id();

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		failed = false;
		const parsed = paymentAccountInput.safeParse({
			branchId: branch?.id ?? null,
			clientKey,
			serverKey,
			isProduction
		});
		errors = parsed.success ? {} : issueFields(parsed.error);
		if (!parsed.success) {
			await focusFirstInvalid(event.currentTarget as HTMLFormElement);
			return;
		}
		busy = true;
		try {
			saved = await call(api['payment-accounts'].put(parsed.data));
			clientKey = saved.clientKey;
			serverKey = '';
			toast.success(m.saved());
		} catch (error) {
			errors = error instanceof ApiError && error.fields ? error.fields : {};
			failed = !Object.keys(errors).length;
		} finally {
			busy = false;
		}
	}
	async function remove() {
		if (!branch) return;
		await call(api['payment-accounts'].delete(undefined, { query: { branchId: branch.id } }));
		saved = undefined;
		clientKey = serverKey = '';
		isProduction = false;
		errors = {};
		failed = false;
		toast.success(m.payment_account_removed());
	}
</script>

<section class="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-6">
	<div>
		<h2 class="text-base font-medium">{m.midtrans()}</h2>
		<p class="text-muted">{m.payment_account_help()}</p>
	</div>
	<form class="bg-raised grid min-w-0 gap-3 rounded-2xl p-4" onsubmit={save} novalidate>
		<TextField
			label={m.client_key()}
			bind:value={clientKey}
			error={errors.clientKey}
			disabled={busy}
		/>
		<Field id={id + '-secret'} label={m.server_key()} error={errors.serverKey}>
			{#snippet children(props)}
				<Input
					{...props}
					type="password"
					autocomplete="new-password"
					bind:value={serverKey}
					disabled={busy}
				/>
			{/snippet}
		</Field>
		{#if saved}<p class="text-muted">{m.server_key_set({ suffix: saved.serverKeyLast4 })}</p>{/if}
		<Checkbox label={m.production()} bind:checked={isProduction} disabled={busy} />
		<p class="text-muted">{isProduction ? m.production_mode() : m.sandbox_mode()}</p>
		{#if failed}<p role="alert" class="text-negative">{m.save_error()}</p>{/if}
		<div><Button type="submit" loading={busy}>{m.save()}</Button></div>
	</form>
</section>
{#if branch && saved}
	<div class="border-rule border-t pt-5">
		<Button variant="danger-outline" onclick={() => (removing = true)} disabled={busy}
			>{m.remove_payment_account()}</Button
		>
	</div>
	<ConfirmAction
		bind:open={removing}
		title={m.remove_payment_account_title({ branch: branch.name })}
		label={m.remove_payment_account()}
		run={remove}
	/>
{/if}
