<script lang="ts">
	import type { BranchChoice } from '$lib/api/session.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import PaymentAccountForm from './PaymentAccountForm.svelte';
	import { loadPaymentAccounts } from './settings';

	let { branch }: { branch: BranchChoice | null } = $props();
	let revision = $state(0);
	const accounts = $derived.by(() => {
		void revision;
		return loadPaymentAccounts();
	});
</script>

{#await accounts}
	<SkeletonRows rows={3} columns={['1fr', 'minmax(0, 2fr)']} />
{:then rows}
	<PaymentAccountForm
		{branch}
		account={rows.find((row) => row.branchId === (branch?.id ?? null))}
	/>
{:catch}<BlockError text={m.payment_accounts_load_error()} onretry={() => revision++} />{/await}
