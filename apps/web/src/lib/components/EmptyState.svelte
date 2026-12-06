<script lang="ts">
	import TextLink from './TextLink.svelte';
	let { text, action }: { text: string; action?: { label: string; href: string } } = $props();
</script>

<div class="grid justify-items-start gap-2 py-3">
	<p>{text}</p>
	{#if action}<TextLink href={action.href}>{action.label}</TextLink>{/if}
</div>
