<script lang="ts">
	import { onMount } from 'svelte';
	import { monthOf } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import type { Branch } from '../branches/branch';
	import EntryForm from './EntryForm.svelte';
	import FinanceMonth from './FinanceMonth.svelte';
	import OfferingsForm from './OfferingsForm.svelte';
	import StartForm from './StartForm.svelte';
	import { getFinance, type Finance, type OpenSheet } from './finance';

	let {
		branch,
		sheet = $bindable(null),
		setStarted
	}: {
		branch: Branch;
		sheet?: OpenSheet | null;
		setStarted: (started: boolean) => void;
	} = $props();
	let finance = $state<Finance>();
	let failed = $state(false);
	let month = $state('');
	let revision = $state(0);
	let changingStart = $state(false);

	async function load() {
		failed = false;
		try {
			finance = await getFinance(branch.id);
			month ||= monthOf(finance.today);
			setStarted(!!finance.book);
		} catch {
			failed = true;
		}
	}
	onMount(() => {
		// This component is made anew for each branch, but the page's buttons are not.
		setStarted(false);
		sheet = null;
		void load();
	});

	function saved(date?: string) {
		sheet = null;
		changingStart = false;
		// Show the month that was written to, or the new transaction seems lost.
		if (date) month = monthOf(date);
		revision++;
		void load();
	}
</script>

{#if finance?.book}
	{@const { book, currency, today } = finance}
	<FinanceMonth
		{branch}
		{book}
		{currency}
		{today}
		{revision}
		bind:month
		open={(next) => (sheet = next)}
		changed={() => saved()}
		changeStart={() => (changingStart = true)}
	/>
	<StaffSheet
		bind:open={() => !!sheet, (open) => !open && (sheet = null)}
		title={sheet?.kind === 'offerings'
			? m.finance_offerings()
			: sheet?.entry
				? m.finance_edit()
				: m.finance_add()}
	>
		{#if sheet?.kind === 'offerings'}
			<OfferingsForm branchId={branch.id} {book} {currency} {today} date={sheet.date} {saved} />
		{:else if sheet}
			<EntryForm branchId={branch.id} {book} {currency} {today} entry={sheet.entry} {saved} />
		{/if}
	</StaffSheet>
	<StaffSheet bind:open={changingStart} title={m.finance_change_start()}>
		{#if changingStart}<StartForm branchId={branch.id} {finance} {saved} />{/if}
	</StaffSheet>
{:else if finance}
	<div class="grid max-w-md gap-4">
		<p>{m.finance_start_text()}</p>
		<StartForm branchId={branch.id} {finance} {saved} />
	</div>
{:else if failed}
	<BlockError text={m.finance_load_error()} onretry={load} />
{:else}
	<SkeletonRows rows={5} columns={['minmax(0, 1fr)', 'minmax(0, 1fr)']} />
{/if}
