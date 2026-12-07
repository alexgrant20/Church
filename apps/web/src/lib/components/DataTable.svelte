<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Table from './ui/table';

	let {
		label,
		columns,
		children
	}: {
		label: string;
		columns: { label: string; width?: string; hiddenLabel?: boolean }[];
		children: Snippet;
	} = $props();
</script>

<Table.Root aria-label={label} class="table-fixed">
	<Table.Header class="bg-surface sticky top-0 z-10">
		<Table.Row>
			{#each columns as column (column.label)}
				<Table.Head
					scope="col"
					style={column.width && `width: ${column.width}`}
					class="max-[640px]:h-0 max-[640px]:border-0 max-[640px]:p-0"
				>
					<span class={column.hiddenLabel ? 'sr-only' : 'max-[640px]:sr-only'}>{column.label}</span>
				</Table.Head>
			{/each}
		</Table.Row>
	</Table.Header>
	<Table.Body>{@render children()}</Table.Body>
</Table.Root>
