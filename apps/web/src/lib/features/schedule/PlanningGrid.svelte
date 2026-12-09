<script lang="ts" module>
	import type { ServiceGridCell } from './GridCell.svelte';
	export type PlanningColumn = { name: string; detail?: string };
	export type PlanningRow = { date: string; cells: (ServiceGridCell | null)[] };
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '$lib/paraglide/messages.js';
	import * as Table from '$lib/components/ui/table';
	import GridCell from './GridCell.svelte';

	let {
		columns,
		rows,
		open,
		clash
	}: {
		columns: PlanningColumn[];
		rows: PlanningRow[];
		open: (row: number, column: number) => void;
		clash?: Snippet<[number, number]>;
	} = $props();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard focus allows the region to scroll.) -->
<div
	data-planning-grid
	role="region"
	aria-label={m.planning_grid()}
	tabindex="0"
	class="border-border bg-surface max-w-full overflow-x-auto rounded-lg border"
>
	<Table.Root class="w-max table-fixed border-separate border-spacing-0 tabular-nums">
		<Table.Header>
			<Table.Row>
				<Table.Head scope="col" class="grid-date">{m.service_date()}</Table.Head>
				{#each columns as column, index (index)}
					<Table.Head scope="col" class="border-rule w-48 border-b px-3 py-2 text-start align-top">
						<div class="font-semibold">{column.name}</div>
						{#if column.detail}<div class="text-muted text-xs font-normal">
								{column.detail}
							</div>{/if}
					</Table.Head>
				{/each}
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each rows as row, rowIndex (row.date)}
				<Table.Row>
					<Table.Head scope="row" class="grid-date">{row.date}</Table.Head>
					{#each row.cells as cell, columnIndex (columnIndex)}
						<Table.Cell
							class="border-rule border-b p-1 align-top wrap-anywhere first:ps-1 last:pe-1"
						>
							<GridCell {cell} open={() => open(rowIndex, columnIndex)} />
							{@render clash?.(rowIndex, columnIndex)}
						</Table.Cell>
					{/each}
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
</div>

<style>
	:global([data-planning-grid] .grid-date) {
		position: sticky;
		inset-inline-start: 0;
		z-index: 1;
		width: 6rem;
		border-inline-end: 1px solid var(--border);
		border-block-end: 1px solid var(--rule);
		background: var(--surface);
		padding: 0.5rem 0.625rem;
		text-align: start;
		vertical-align: top;
	}
</style>
