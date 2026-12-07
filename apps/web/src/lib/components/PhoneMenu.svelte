<script lang="ts">
	import type { Snippet } from 'svelte';
	import Menu from '@lucide/svelte/icons/menu';
	import { m } from '$lib/paraglide/messages.js';
	import * as Sheet from './ui/sheet';

	let { children }: { children: Snippet<[() => void]> } = $props();
	let open = $state(false);
</script>

<Sheet.Root bind:open>
	<Sheet.Trigger class="ui-icon-button" aria-label={m.menu()}
		><Menu aria-hidden="true" /></Sheet.Trigger
	>
	<Sheet.Content class="staff-menu" aria-describedby={undefined}>
		<Sheet.Title class="mr-10">{m.menu()}</Sheet.Title>
		{@render children(() => (open = false))}
	</Sheet.Content>
</Sheet.Root>

<style>
	:global(.ui-sheet.staff-menu) {
		inset: 0;
		grid-template-rows: auto auto 1fr;
		width: 100%;
		height: 100dvh;
		max-height: none;
		gap: 0.5rem;
		padding: 0.75rem 1rem max(1rem, env(safe-area-inset-bottom));
		border: 0;
		border-radius: 0;
	}
</style>
