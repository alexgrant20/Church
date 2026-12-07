<script lang="ts">
	import type { Snippet } from 'svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { session } from '$lib/api/session.svelte';

	let { children }: { children: Snippet } = $props();
	const allowed = $derived(session.actor?.roles.some(({ role }) => role === 'superadmin'));
</script>

<svelte:head
	>{#if !allowed}<title>{m.page_not_found()}</title>{/if}</svelte:head
>
{#if allowed}
	{@render children()}
{:else}
	<PageTitle title={m.page_not_found()} />
	<BlockError text={m.page_not_found_message()} />
	<TextLink href="/people">{m.back_to_people()}</TextLink>
{/if}
