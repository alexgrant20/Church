<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { ApiError } from '$lib/api/api';
	import AppShell from '$lib/components/AppShell.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import { fieldError } from '$lib/utils/field-error';
	import { session } from '$lib/api/session.svelte';
	import { hasAdminRole, hasPastorRole } from '$lib/api/staff-access';
	import { m } from '$lib/paraglide/messages.js';

	let { children }: { children: Snippet } = $props();
	let error = $state('');

	async function load() {
		error = '';
		try {
			await session.load();
		} catch (cause) {
			if (!(cause instanceof ApiError && cause.status === 401))
				error = fieldError(cause instanceof ApiError ? cause.code : 'error_unexpected');
		}
	}
	onMount(() => {
		if (!session.actor) void load();
	});
</script>

{#if session.actor && (hasAdminRole(session.actor.roles) || hasPastorRole(session.actor.roles))}
	<AppShell actor={session.actor} {children} />
{:else}
	<main class="p-4">
		{#if session.actor}<BlockError text={m.page_not_found_message()} />
		{:else if error}<BlockError text={error} onretry={load} />
		{:else}<SkeletonRows rows={1} columns={['10rem']} />{/if}
	</main>
{/if}
