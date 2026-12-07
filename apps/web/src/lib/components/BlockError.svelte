<script lang="ts">
	import { Button } from './ui/button';
	import { m } from '$lib/paraglide/messages.js';
	let { text, onretry }: { text: string; onretry?: () => void } = $props();
</script>

<div class="grid justify-items-start gap-2 py-3">
	<p role="alert">{text}</p>
	{#if onretry}<Button variant="secondary" onclick={onretry}>{m.retry()}</Button>{/if}
</div>
