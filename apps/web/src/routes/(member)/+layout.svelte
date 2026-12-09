<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import MemberShell from '$lib/components/MemberShell.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { session } from '$lib/api/session.svelte';
	import { fieldError } from '$lib/utils/field-error';
	import { m } from '$lib/paraglide/messages.js';

	let { children }: { children: Snippet } = $props();
	let error = $state('');

	async function load() {
		error = '';
		try {
			await session.load();
		} catch (cause) {
			// A 401 has already sent the visitor to sign in.
			if (!(cause instanceof ApiError && cause.status === 401))
				error = fieldError(cause instanceof ApiError ? cause.code : 'error_unexpected');
		}
	}
	onMount(() => {
		if (!session.actor) void load();
	});
</script>

<MemberShell
	title={session.actor?.homeBranchName ?? m.app_name()}
	signedIn={!!session.actor}
	showSignOut
>
	{#if session.actor}
		{@render children()}
	{:else if error}
		<BlockError text={error} onretry={load} />
	{:else}
		<div role="status" aria-label={m.loading()}><Skeleton class="h-8 w-2/3" /></div>
	{/if}
</MemberShell>
