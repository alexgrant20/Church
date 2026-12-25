<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from '$lib/components/ui/button';
	import TextLink from '$lib/components/TextLink.svelte';
	import FinanceScreen from '$lib/features/finance/FinanceScreen.svelte';
	import type { OpenSheet } from '$lib/features/finance/finance';
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';

	let sheet = $state<OpenSheet | null>(null);
	let started = $state(false);
</script>

<svelte:head><title>{m.finance()}</title></svelte:head>

<BranchWorkspace title={m.finance()}>
	{#snippet actions()}<TextLink href="/finance/categories" data-no-print
			>{m.finance_categories()}</TextLink
		>{/snippet}
	{#snippet primary()}
		{#if started}
			<Button variant="secondary" onclick={() => (sheet = { kind: 'offerings' })}
				>{m.finance_record_offerings()}</Button
			>
			<Button onclick={() => (sheet = { kind: 'entry' })}>{m.finance_add()}</Button>
		{/if}
	{/snippet}
	{#snippet children(branch)}<FinanceScreen
			{branch}
			bind:sheet
			setStarted={(value) => (started = value)}
		/>{/snippet}
</BranchWorkspace>
