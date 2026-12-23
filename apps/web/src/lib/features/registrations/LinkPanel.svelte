<script lang="ts">
	import { api, call } from '$lib/api/api';
	import { session } from '$lib/api/session.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '../../components/BlockError.svelte';
	import * as Alert from '../../components/ui/alert-dialog';
	import { Button } from '../../components/ui/button';
	import { Skeleton } from '../../components/ui/skeleton';
	import { toast } from '../../components/ui/sonner';
	import QrCode from './QrCode.svelte';
	import { registrationUrl } from './registrations';

	const branchId = $derived(session.currentBranchId);
	const branchName = $derived(session.currentBranchName ?? '');
	let request = $derived(branchId ? load(branchId) : null);
	let open = $state(false);
	let busy = $state(false);
	let error = $state('');

	async function load(id: string) {
		return registrationUrl((await call(api.branches({ id })['registration-link'].get())).token);
	}

	async function rotate() {
		if (!branchId || busy) return;
		busy = true;
		error = '';
		try {
			const { token } = await call(api.branches({ id: branchId })['registration-link'].post());
			request = Promise.resolve(registrationUrl(token));
			open = false;
			toast.success(m.link_rotated());
		} catch {
			error = m.rotate_link_error();
		} finally {
			busy = false;
		}
	}

	async function copy(url: string) {
		await navigator.clipboard.writeText(url);
		toast.success(m.link_copied());
	}
</script>

<section class="link-panel bg-raised grid gap-3 rounded-2xl p-4" aria-labelledby="link-heading">
	<h2 id="link-heading" class="text-base">{m.registration_link()}</h2>
	{#if !request}
		<p class="text-muted">{m.choose_branch_for_link()}</p>
	{:else}
		{#await request}
			<div role="status" aria-label={m.loading()} class="flex flex-wrap items-start gap-4">
				<Skeleton class="size-40" /><Skeleton class="h-5 w-80 max-w-full" />
			</div>
		{:then url}
			<div class="flex flex-wrap items-start gap-4">
				<div class="rounded-lg bg-white p-2">
					<QrCode text={url} label={m.qr_code_for({ branch: branchName })} />
				</div>
				<div class="grid min-w-0 flex-[1_1_18rem] content-start gap-2">
					<p class="print-only text-lg font-semibold">{branchName}</p>
					<p data-testid="registration-url" class="font-mono wrap-anywhere">{url}</p>
					<small class="no-print">{m.registration_link_hint()}</small>
					<div class="no-print flex flex-wrap gap-2">
						<Button variant="secondary" onclick={() => copy(url)}>{m.copy_link()}</Button>
						<Button variant="secondary" onclick={() => window.print()}>{m.print()}</Button>
						<Button variant="danger-outline" onclick={() => (open = true)}>{m.rotate_link()}</Button
						>
					</div>
				</div>
			</div>
		{:catch}
			<BlockError text={m.load_link_error()} onretry={() => (request = load(branchId!))} />
		{/await}
	{/if}
</section>

<Alert.Root bind:open>
	<Alert.Content escapeKeydownBehavior={busy ? 'ignore' : 'close'}>
		<Alert.Title class="wrap-anywhere">{m.confirm_rotate_link({ branch: branchName })}</Alert.Title>
		<Alert.Description>{m.rotate_link_description()}</Alert.Description>
		{#if error}<p role="alert" class="text-negative">{error}</p>{/if}
		<Alert.Footer>
			<Alert.Cancel disabled={busy}>{m.cancel()}</Alert.Cancel>
			<Alert.Action disabled={busy} aria-busy={busy} onclick={rotate}
				>{m.rotate_link()}</Alert.Action
			>
		</Alert.Footer>
	</Alert.Content>
</Alert.Root>

<style>
	.print-only {
		display: none;
	}
	@media print {
		:global(body *) {
			visibility: hidden;
		}
		.link-panel,
		.link-panel :global(*) {
			visibility: visible;
		}
		.link-panel {
			position: absolute;
			inset: 0 auto auto 0;
			background: #ffffff;
			color: #000000;
		}
		.print-only {
			display: block;
		}
		.no-print {
			display: none;
		}
	}
</style>
