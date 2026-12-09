<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { session, type Me } from '$lib/api/session.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { children, guestsOnly = false }: { children: Snippet<[Me | null]>; guestsOnly?: boolean } =
		$props();
	let ready = $state(false);
	let error = $state(false);

	async function load() {
		error = false;
		try {
			if (!session.actor) await session.load(true);
			if (guestsOnly && session.actor) await goto(resolve('/'), { replaceState: true });
			else ready = true;
		} catch {
			error = true;
		}
	}

	onMount(() => {
		void load();
	});
</script>

{#if ready}
	{@render children(session.actor)}
{:else}
	<div class="density-member mx-auto w-full max-w-160 px-4 py-5">
		{#if error}<BlockError text={m.error_connection()} onretry={load} />
		{:else}<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />{/if}
	</div>
{/if}
