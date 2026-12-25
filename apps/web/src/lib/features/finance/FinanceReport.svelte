<script lang="ts">
	import { financePlaces, formatMoney, type Currency } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import { placeLabels, type MonthReport } from './finance';

	let { report, currency }: { report: MonthReport; currency: Currency } = $props();
	const columns = ['opening', 'in', 'out', 'moved', 'closing'] as const;
	const labels = {
		opening: m.finance_opening,
		in: m.finance_in,
		out: m.finance_out,
		moved: m.finance_moved,
		closing: m.finance_closing
	};
	const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);
	const places = $derived(
		financePlaces.filter(
			(place) => place !== 'midtrans' || columns.some((column) => report.places.midtrans[column])
		)
	);
	const rows = $derived([
		...places.map((place) => ({ label: placeLabels[place](), ...report.places[place] })),
		{
			label: m.finance_total(),
			opening: sum(places.map((place) => report.places[place].opening)),
			in: sum(places.map((place) => report.places[place].in)),
			out: sum(places.map((place) => report.places[place].out)),
			moved: null,
			closing: sum(places.map((place) => report.places[place].closing))
		}
	]);
	const income = $derived([
		...report.income,
		...report.events.map(({ id, name, amount }) => ({
			id,
			name: m.finance_event_line({ title: name }),
			amount
		}))
	]);
</script>

{#snippet money(amount: number | null, balance = false)}<span
		class={[amount === null && 'text-muted', balance && Number(amount) < 0 && 'text-negative']}
		>{amount === null ? m.missing_value() : formatMoney(amount, currency)}</span
	>{/snippet}

<div class="@container grid gap-4">
	<!-- Where five amounts do not fit, each place is a small block with its labels. -->
	<table class="block w-full tabular-nums @2xl:table print:table" aria-label={m.finance_balances()}>
		<thead class="text-muted sr-only text-xs @2xl:not-sr-only print:not-sr-only">
			<tr class="border-rule border-b">
				<th scope="col" class="py-2 text-left font-normal">{m.finance_place()}</th>
				{#each columns as column (column)}<th scope="col" class="py-2 pl-3 text-right font-normal"
						>{labels[column]()}</th
					>{/each}
			</tr>
		</thead>
		<tbody class="block @2xl:table-row-group print:table-row-group">
			{#each rows as row (row.label)}
				<tr
					class="border-rule block border-b py-2 last:font-semibold @2xl:table-row print:table-row"
				>
					<th
						scope="row"
						class="block text-left font-semibold @2xl:table-cell @2xl:py-3 print:table-cell print:py-3"
						>{row.label}</th
					>
					{#each columns as column (column)}
						<td
							class={[
								'flex flex-wrap justify-between gap-x-3 whitespace-nowrap @2xl:table-cell @2xl:py-3 @2xl:pl-3 @2xl:text-right print:table-cell print:py-3 print:pl-3 print:text-right',
								column === 'closing' && 'font-semibold'
							]}
							><span class="text-muted font-normal @2xl:hidden print:hidden"
								>{labels[column]()}</span
							>{@render money(row[column], column === 'opening' || column === 'closing')}</td
						>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>

	{#snippet lines(
		title: string,
		items: { id: string; name: string; amount: number }[],
		empty: string
	)}
		<section data-print-item class="min-w-0">
			<h3 class="border-rule border-b py-2 font-semibold">{title}</h3>
			{#if items.length}
				<dl class="tabular-nums">
					{#each items as { id, name, amount } (id)}
						<div class="border-rule flex flex-wrap justify-between gap-x-3 border-b py-2">
							<dt class="min-w-0 wrap-anywhere">{name}</dt>
							<dd class="whitespace-nowrap">{@render money(amount)}</dd>
						</div>
					{/each}
					<div class="flex flex-wrap justify-between gap-x-3 py-2 font-semibold">
						<dt>{m.finance_total()}</dt>
						<dd class="whitespace-nowrap">
							{@render money(sum(items.map(({ amount }) => amount)))}
						</dd>
					</div>
				</dl>
			{:else}<p class="text-muted py-2">{empty}</p>{/if}
		</section>
	{/snippet}

	<div class="grid gap-x-8 gap-y-4 @2xl:grid-cols-2 print:grid-cols-2">
		{@render lines(m.finance_income(), income, m.finance_no_income())}
		{@render lines(m.finance_expenses(), report.expenses, m.finance_no_expenses())}
	</div>
	{#if report.otherCurrency}<p>{m.finance_other_currency()}</p>{/if}
</div>
