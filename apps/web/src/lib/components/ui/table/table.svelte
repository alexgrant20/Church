<script lang="ts">
	import { cn, type WithElementRef } from '$lib/utils/utils.js';
	import type { HTMLTableAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLTableAttributes> = $props();
</script>

<div data-slot="table-container" class="w-full min-w-0">
	<table
		bind:this={ref}
		data-slot="table"
		class={cn('w-full caption-bottom', className)}
		{...restProps}
	>
		{@render children?.()}
	</table>
</div>
