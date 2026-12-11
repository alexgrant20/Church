<script lang="ts">
	import { canManageBranch } from '$lib/api/staff-access';
	import { session } from '$lib/api/session.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import BookingSteps from './BookingSteps.svelte';
	import type { getCounterEvent } from './counter-api';

	let {
		event,
		sessionId
	}: { event: Awaited<ReturnType<typeof getCounterEvent>>; sessionId?: string } = $props();
	const allowTransfer = $derived(canManageBranch(session.actor?.roles ?? [], event.branchId));
	let confirmed = $state(false);
	function onCounterCreated(ticketCode: string) {
		confirmed = true;
		toast.success(m.counter_success({ code: ticketCode }));
	}
</script>

<div class="grid min-w-0 gap-4">
	<div class="flex flex-wrap items-center justify-between gap-x-4">
		<TextLink href="/door" class="inline-flex min-h-12 items-center">{m.door()}</TextLink>
		<TextLink href="/door/takings" class="inline-flex min-h-12 items-center"
			>{m.counter_takings()}</TextLink
		>
	</div>
	<h1 class="text-2xl font-semibold wrap-anywhere">{event.title}</h1>
	{#if confirmed}
		<Button onclick={() => (confirmed = false)}>{m.counter_new()}</Button>
	{:else if !event.bookingOpen}
		<BlockError text={m.counter_closed()} />
	{:else}
		<BookingSteps {event} mode="counter" {sessionId} {allowTransfer} {onCounterCreated} />
	{/if}
</div>
