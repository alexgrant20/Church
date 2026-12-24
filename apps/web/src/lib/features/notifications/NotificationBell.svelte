<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import StaffSheet from '$lib/components/StaffSheet.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button, buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { keepFresh } from '$lib/utils/keep-fresh.svelte';
	import NotificationList from './NotificationList.svelte';
	import { notifications } from './notifications.svelte';

	// Staff keep their page and read the list beside it; members get a page of their own.
	let { sheet = false }: { sheet?: boolean } = $props();
	let open = $state(false);
	const count = $derived(notifications.unread);
	const label = $derived(count ? m.notifications_unread({ count }) : m.notifications());
	const look = 'text-muted min-w-8 gap-1 px-1.5';

	keepFresh(() => void notifications.refresh());
</script>

{#snippet content()}
	<Bell aria-hidden="true" />
	{#if count}
		<span aria-hidden="true" class="text-text text-[0.9375rem] font-semibold tabular-nums"
			>{count > 99 ? '99+' : count}</span
		>
	{/if}
{/snippet}

{#if sheet}
	<Button
		variant="tertiary"
		aria-label={label}
		aria-haspopup="dialog"
		class={look}
		onclick={() => (open = true)}>{@render content()}</Button
	>
	<StaffSheet bind:open title={m.notifications()}>
		<NotificationList onopen={() => (open = false)} />
	</StaffSheet>
{:else}
	<TextLink
		href="/notifications"
		aria-label={label}
		class={[buttonVariants({ variant: 'tertiary' }), look, 'min-w-12']}
		>{@render content()}</TextLink
	>
{/if}
