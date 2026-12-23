<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from './BlockError.svelte';
	import { Button } from './ui/button';
	import * as Alert from './ui/alert-dialog';
	let {
		open = $bindable(false),
		title,
		description,
		label,
		dismiss = m.cancel(),
		run,
		errorText,
		density = 'staff'
	}: {
		open?: boolean;
		title: string;
		description?: string;
		label: string;
		dismiss?: string;
		run: () => void | Promise<void>;
		errorText?: string;
		density?: 'staff' | 'member';
	} = $props();
	let busy = $state(false);
	let failed = $state(false);
	$effect(() => {
		if (!open) failed = false;
	});
	async function confirm() {
		if (busy) return;
		busy = true;
		failed = false;
		try {
			await run();
			open = false;
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

<Alert.Root bind:open>
	<Alert.Content
		class={density === 'member' ? 'density-member' : undefined}
		escapeKeydownBehavior={busy ? 'ignore' : 'close'}
	>
		<Alert.Title>{title}</Alert.Title>
		{#if description}<Alert.Description>{description}</Alert.Description>{/if}
		{#if failed}<BlockError text={errorText ?? m.error_unexpected()} onretry={confirm} />{/if}
		<Alert.Footer>
			<Alert.Cancel disabled={busy}>{dismiss}</Alert.Cancel>
			<Button variant="danger-outline" loading={busy} onclick={confirm}>{label}</Button>
		</Alert.Footer>
	</Alert.Content>
</Alert.Root>
