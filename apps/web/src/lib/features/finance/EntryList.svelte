<script lang="ts">
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import { formatMoney, type Currency, type FinanceEntryKind } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import { Button } from '$lib/components/ui/button';
	import { dayLabel, loadEntries, placeLabels, type Entry, type OpenSheet } from './finance';

	let {
		branchId,
		month,
		currency,
		revision,
		open
	}: {
		branchId: string;
		month: string;
		currency: Currency;
		revision: number;
		open: (sheet: OpenSheet) => void;
	} = $props();
	const filters: { kind?: FinanceEntryKind; label: () => string }[] = [
		{ label: m.finance_all },
		{ kind: 'offering', label: m.finance_offerings },
		{ kind: 'income', label: m.finance_income },
		{ kind: 'expense', label: m.finance_expenses },
		{ kind: 'transfer', label: m.finance_moves }
	];
	let filter = $state<FinanceEntryKind>();

	const name = (entry: Entry) =>
		entry.categoryName ??
		m.finance_moved_between({
			from: placeLabels[entry.place](),
			to: entry.toPlace ? placeLabels[entry.toPlace]() : ''
		});
	const details = (entry: Entry) => [
		...(entry.kind === 'transfer' ? [] : [placeLabels[entry.place]()]),
		m.finance_recorded_by({ name: entry.recordedBy }),
		...(entry.note ? [entry.note] : [])
	];
</script>

<div class="grid gap-3">
	<div
		role="group"
		aria-label={m.finance_filter()}
		class="-mx-1 flex gap-2 overflow-x-auto p-1 sm:flex-wrap"
	>
		{#each filters as { kind, label } (label)}
			<Button
				variant="secondary"
				class={['shrink-0 whitespace-nowrap', filter === kind && 'bg-active!']}
				aria-pressed={filter === kind}
				onclick={() => (filter = kind)}>{label()}</Button
			>
		{/each}
	</div>
	<section class="border-rule border-t" aria-label={m.finance_transactions()}>
		<InfiniteList
			load={(cursor) => loadEntries(branchId, month, filter, cursor)}
			key={(entry) => entry.id}
			resetKey={[month, filter, revision]}
			errorText={m.finance_transactions_error()}
		>
			{#snippet row(entry)}
				<Button
					variant="tertiary"
					class="border-rule min-h-12 w-full justify-start rounded-none border-x-0 border-t-0 border-b px-0 py-2 text-start [&>span]:w-full"
					onclick={() =>
						open(
							entry.kind === 'offering'
								? { kind: 'offerings', date: entry.date }
								: { kind: 'entry', entry }
						)}
				>
					<span
						class="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 wrap-anywhere sm:grid-cols-[7rem_minmax(0,1fr)_auto]"
					>
						<span class="text-muted text-xs tabular-nums max-sm:order-1"
							>{dayLabel(entry.date)}</span
						>
						<span class="max-sm:order-3 max-sm:col-span-2">
							<span class="block font-semibold">{name(entry)}</span>
							<span class="text-muted flex flex-wrap gap-x-4 text-xs"
								>{#each details(entry) as detail (detail)}<span>{detail}</span>{/each}</span
							>
						</span>
						<span class="flex items-center gap-2 whitespace-nowrap tabular-nums max-sm:order-2">
							{#if entry.receiptId}<Paperclip aria-hidden="true" class="text-muted size-4" /><span
									class="sr-only">{m.finance_has_receipt()}</span
								>{/if}
							{formatMoney(entry.kind === 'expense' ? -entry.amount : entry.amount, currency)}
						</span>
					</span>
				</Button>
			{/snippet}
			{#snippet empty()}<EmptyState text={m.finance_no_transactions()} />{/snippet}
		</InfiniteList>
	</section>
</div>
