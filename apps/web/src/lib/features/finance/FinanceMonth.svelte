<script lang="ts">
	import { untrack } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Printer from '@lucide/svelte/icons/printer';
	import { addMonths, type Currency, monthOf } from '@grii/shared';
	import { call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import PrintHeader from '$lib/components/PrintHeader.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import * as Tabs from '$lib/components/ui/tabs';
	import type { Branch } from '../branches/branch';
	import EntryList from './EntryList.svelte';
	import FinanceReport from './FinanceReport.svelte';
	import {
		financeApi,
		getMonth,
		monthLabel,
		type Finance,
		type MonthReport,
		type OpenSheet
	} from './finance';

	let {
		branch,
		book,
		currency,
		today,
		revision,
		month = $bindable(),
		open,
		changed,
		changeStart
	}: {
		branch: Branch;
		book: NonNullable<Finance['book']>;
		currency: Currency;
		today: string;
		revision: number;
		month: string;
		open: (sheet: OpenSheet) => void;
		changed: () => void;
		changeStart: () => void;
	} = $props();
	let tab = $state('summary');
	let report = $state<{ month: string; data: MonthReport }>();
	let failed = $state(false);
	let retries = $state(0);
	let confirming = $state<'close' | 'reopen' | null>(null);
	const label = $derived(monthLabel(month));

	$effect(() => {
		void [revision, retries];
		const wanted = month;
		let active = true;
		failed = false;
		// Never show one month's amounts under the name of another.
		if (untrack(() => report?.month) !== wanted) report = undefined;
		getMonth(branch.id, wanted).then(
			(data) => active && (report = { month: wanted, data }),
			() => active && (failed = true)
		);
		return () => {
			active = false;
		};
	});

	async function setClosed() {
		const closing = confirming === 'close';
		await call(financeApi(branch.id)[closing ? 'close' : 'reopen'].post({ month }));
		toast.success(
			closing
				? m.finance_month_closed({ month: label })
				: m.finance_month_reopened({ month: label })
		);
		changed();
	}
</script>

{#snippet step(count: number, name: string, Icon: typeof ChevronLeft, disabled: boolean)}
	<Button
		variant="tertiary"
		size="icon"
		aria-label={name}
		{disabled}
		onclick={() => (month = addMonths(month, count))}><Icon aria-hidden="true" /></Button
	>
{/snippet}

<div data-no-print class="flex flex-wrap items-center justify-between gap-2">
	<div class="-ml-2 flex flex-wrap items-center gap-1">
		{@render step(-1, m.finance_previous_month(), ChevronLeft, month <= book.firstMonth)}
		<h2 class="text-base font-semibold" aria-live="polite">{label}</h2>
		{@render step(1, m.finance_next_month(), ChevronRight, month >= monthOf(today))}
		{#if report}<StatusPill
				tone={report.data.closed ? 'neutral' : 'positive'}
				label={report.data.closed ? m.finance_closed() : m.finance_open()}
			/>{/if}
	</div>
	<div class="flex flex-wrap items-center gap-2">
		{#if report?.data.canClose}<Button variant="secondary" onclick={() => (confirming = 'close')}
				>{m.finance_close()}</Button
			>{/if}
		{#if report?.data.canReopen}<Button variant="secondary" onclick={() => (confirming = 'reopen')}
				>{m.finance_reopen()}</Button
			>{/if}
	</div>
</div>

<Tabs.Root bind:value={tab}>
	<Tabs.List aria-label={m.finance()} data-no-print>
		<Tabs.Trigger value="summary">{m.finance_summary()}</Tabs.Trigger>
		<Tabs.Trigger value="transactions">{m.finance_transactions()}</Tabs.Trigger>
	</Tabs.List>
	<Tabs.Content value="summary" class="grid gap-4">
		{#if report}
			<PrintHeader
				branchName={branch.name}
				subtitle={report.data.closed
					? m.finance_report({ month: label })
					: m.finance_report_open({ month: label })}
			/>
			<FinanceReport report={report.data} {currency} />
			<div data-no-print class="flex flex-wrap gap-2">
				<Button variant="secondary" onclick={() => window.print()}
					><Printer aria-hidden="true" />{m.print_page()}</Button
				>
				{#if !book.closedThrough}<Button
						variant="tertiary"
						class="whitespace-normal"
						onclick={changeStart}>{m.finance_change_start()}</Button
					>{/if}
			</div>
		{/if}
		{#if failed}
			<BlockError text={m.finance_month_error()} onretry={() => retries++} />
		{:else if !report}
			<SkeletonRows rows={5} columns={['minmax(0, 1fr)', 'minmax(0, 1fr)', 'minmax(0, 1fr)']} />
		{/if}
	</Tabs.Content>
	<Tabs.Content value="transactions">
		<EntryList branchId={branch.id} {month} {currency} {revision} {open} />
	</Tabs.Content>
</Tabs.Root>

<ConfirmAction
	bind:open={() => !!confirming, (next) => !next && (confirming = null)}
	title={confirming === 'reopen'
		? m.finance_reopen_title({ month: label })
		: m.finance_close_title({ month: label })}
	description={confirming === 'reopen'
		? m.finance_reopen_description()
		: m.finance_close_description()}
	label={confirming === 'reopen' ? m.finance_reopen() : m.finance_close()}
	run={setClosed}
/>
