<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { ApiError } from '$lib/api/api';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { fieldError } from '$lib/utils/field-error';
	import { formatHistoryDate } from '$lib/utils/format';
	import { listNotifications, notifications, type NotificationItem } from './notifications.svelte';

	let { onopen }: { onopen?: () => void } = $props();
	// The first page on screen, newest first; undefined until it is loaded.
	let seen = $state.raw<string[]>();
	let revision = $state(0);
	let marking = $state(false);
	const tapped = new SvelteSet<string>();
	// The API writes the lines, so another language means other lines.
	const resetKey = $derived([getLocale(), revision].join());

	$effect(() => {
		// UUID v7 ids sort by time, and an empty list comes before any id.
		if (seen && notifications.newest > (seen[0] ?? '')) untrack(() => revision++);
	});

	async function load(cursor: string | null) {
		const page = await listNotifications(cursor);
		if (!cursor) seen = page.items.map(({ id }) => id);
		return page;
	}

	async function read(item: NotificationItem) {
		if (item.read || tapped.has(item.id)) return;
		tapped.add(item.id);
		if (!(await notifications.read(item.id))) tapped.delete(item.id);
	}

	async function readAll() {
		if (!seen?.length) return;
		marking = true;
		try {
			await notifications.readSeen(seen);
			revision++;
		} catch (error) {
			toast.error(fieldError(error instanceof ApiError ? error.code : 'error_unexpected'));
		} finally {
			marking = false;
		}
	}
</script>

{#snippet line(item: NotificationItem, unread: boolean)}
	<span
		aria-hidden="true"
		class={['mt-[0.5em] size-2 rounded-full', unread ? 'bg-text' : 'bg-transparent']}
	></span>
	<span class="grid min-w-0 gap-1 wrap-anywhere">
		<span class="flex flex-wrap items-baseline justify-between gap-x-3">
			<span class={unread ? 'font-semibold' : ''}
				>{item.title}{#if unread}<span class="sr-only">{m.notification_unread()}</span>{/if}</span
			>
			<small class="text-muted tabular-nums">{formatHistoryDate(new Date(item.createdAt))}</small>
		</span>
		{#if item.detail}<span class="text-muted whitespace-pre-line">{item.detail}</span>{/if}
	</span>
{/snippet}

<div class="grid gap-3">
	{#if seen?.length && notifications.unread}
		<Button variant="secondary" class="justify-self-end" loading={marking} onclick={readAll}
			>{m.notifications_read_all()}</Button
		>
	{/if}
	<div>
		<InfiniteList {load} {resetKey} key={({ id }) => id} errorText={m.load_notifications_error()}>
			{#snippet row(item)}
				{@const unread = !item.read && !tapped.has(item.id)}
				{@const look =
					'border-rule grid min-h-12 w-full grid-cols-[0.5rem_minmax(0,1fr)] items-start gap-3 border-b px-1 py-3 text-left'}
				{#if item.path}
					<TextLink
						href={item.path}
						class={[look, 'hover:bg-raised no-underline']}
						onclick={() => {
							void read(item);
							onopen?.();
						}}>{@render line(item, unread)}</TextLink
					>
				{:else if unread}
					<button
						type="button"
						class={[look, 'hover:bg-raised appearance-none bg-transparent']}
						onclick={() => read(item)}>{@render line(item, unread)}</button
					>
				{:else}
					<div class={look}>{@render line(item, unread)}</div>
				{/if}
			{/snippet}
			{#snippet empty()}<EmptyState text={m.notifications_empty()} />{/snippet}
		</InfiniteList>
	</div>
</div>
