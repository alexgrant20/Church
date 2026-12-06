<script lang="ts">
	import type { Snippet } from 'svelte';
	let { title, subtitle, actions }: { title: string; subtitle?: string; actions?: Snippet } =
		$props();
</script>

<header class="flex flex-wrap items-center justify-between gap-3">
	<div class="min-w-0 wrap-anywhere">
		<h1>{title}</h1>
		{#if subtitle}<p class="text-muted mt-1">{subtitle}</p>{/if}
	</div>
	{#if actions}<div class="flex flex-wrap items-center gap-2">{@render actions()}</div>{/if}
</header>
