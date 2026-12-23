<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { Button } from '$lib/components/ui/button';
	import BlockError from '$lib/components/BlockError.svelte';

	let {
		ready,
		busy,
		failed,
		publish
	}: { ready: number; busy: boolean; failed: boolean; publish: () => void } = $props();
	const count = $derived(new Intl.NumberFormat(getLocale()).format(ready));
</script>

<!-- The bar reaches over the sheet's padding, so rows never show below it. -->
<footer
	class="border-border bg-surface sticky -bottom-4 z-10 -mb-4 grid gap-2 border-t pt-3 pb-4 min-[1100px]:-bottom-6 min-[1100px]:-mb-6 min-[1100px]:pb-6"
>
	{#if failed}<BlockError text={m.publish_error()} onretry={publish} />{/if}
	<div class="flex flex-wrap items-center justify-between gap-2">
		<p class="font-medium tabular-nums">
			{ready === 1 ? m.single_draft_ready() : m.drafts_ready({ count })}
		</p>
		<Button disabled={!ready} loading={busy} onclick={publish}
			>{ready === 1 ? m.publish_single_service() : m.publish_services({ count })}</Button
		>
	</div>
</footer>
