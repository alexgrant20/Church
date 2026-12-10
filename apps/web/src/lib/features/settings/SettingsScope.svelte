<script lang="ts">
	import type { Snippet } from 'svelte';
	import { session, type BranchChoice } from '$lib/api/session.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import BranchSwitcher from '$lib/features/branches/BranchSwitcher.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let {
		title,
		superadminOnly = false,
		children
	}: {
		title: string;
		superadminOnly?: boolean;
		children: Snippet<[BranchChoice | null]>;
	} = $props();
	const actor = $derived(session.actor);
	const superadmin = $derived(actor?.roles.some(({ role }) => role === 'superadmin') ?? false);
	const roles = $derived(actor?.roles.filter(({ role }) => role === 'branch_admin') ?? []);
	const initial = $derived(
		roles.find(({ branchId }) => branchId === session.currentBranchId) ?? roles[0]
	);
	let picked = $state<BranchChoice | null>();
	const scope = $derived(
		picked !== undefined
			? picked
			: !superadmin && initial?.branchId && initial.branchName
				? { id: initial.branchId, name: initial.branchName }
				: null
	);
</script>

<div class="mx-auto grid w-full max-w-288 min-w-0 gap-5">
	{#if actor && (superadmin || (!superadminOnly && roles.length))}
		<PageTitle {title} />
		<div class="w-full max-w-72">
			<BranchSwitcher
				actor={{ ...actor, roles }}
				{superadmin}
				allowAll={superadmin}
				allLabel={m.settings_source_church()}
				selection={scope}
				onchoose={(next) => (picked = next)}
			/>
		</div>
		{#key scope?.id}{@render children(scope)}{/key}
	{:else}
		<PageTitle title={m.page_not_found()} />
		<BlockError text={m.page_not_found_message()} />
	{/if}
</div>
