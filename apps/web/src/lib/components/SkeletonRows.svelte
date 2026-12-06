<script lang="ts">
	import { Skeleton } from './ui/skeleton';
	import { m } from '$lib/paraglide/messages.js';
	let { rows, columns }: { rows: number; columns: string[] } = $props();
</script>

<div role="status" aria-label={m.loading()}>
	{#each Array(rows).keys() as row (row)}
		<div
			class="grid min-h-12 items-center gap-3 border-b border-[var(--rule)]"
			style:grid-template-columns={columns.join(' ')}
			aria-hidden="true"
		>
			{#each columns.keys() as column (column)}
				<Skeleton class="h-3 w-3/4" />
			{/each}
		</div>
	{/each}
</div>
