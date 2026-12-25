<script lang="ts">
	import type { Snippet } from 'svelte';
	import { session } from '$lib/api/session.svelte';
	import { canUseFinance } from '$lib/api/staff-access';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { children }: { children: Snippet } = $props();
	const allowed = $derived(session.actor && canUseFinance(session.actor.roles));
</script>

<svelte:head
	>{#if !allowed}<title>{m.page_not_found()}</title>{/if}</svelte:head
>
{#if allowed}
	{@render children()}
{:else}
	<PageTitle title={m.page_not_found()} />
	<BlockError text={m.page_not_found_message()} />
{/if}
