<script lang="ts">
	import type { Snippet } from 'svelte';
	import { session } from '$lib/api/session.svelte';
	import { hasAdminRole } from '$lib/api/staff-access';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import BranchSwitcher from '../branches/BranchSwitcher.svelte';
	import { getBranch, type Branch } from '../branches/branch';

	let {
		title,
		children,
		actions: links,
		primary
	}: {
		title: string;
		children: Snippet<[Branch]>;
		actions?: Snippet;
		primary?: Snippet;
	} = $props();
	const actor = $derived(session.actor);
	const admin = $derived(actor && hasAdminRole(actor.roles));
	const superadmin = $derived(actor?.roles.some(({ role }) => role === 'superadmin') ?? false);
	const adminRoles = $derived(actor?.roles.filter(({ role }) => role === 'branch_admin') ?? []);
	const branchId = $derived(
		superadmin || adminRoles.some(({ branchId }) => branchId === session.currentBranchId)
			? session.currentBranchId
			: (adminRoles[0]?.branchId ?? null)
	);
	let revision = $state(0);
	const loading = $derived.by(() => {
		void revision;
		void session.branchRevision;
		return admin && branchId ? getBranch(branchId) : null;
	});
</script>

{#if actor && admin}
	<div class="grid min-w-0 gap-4">
		<PageTitle {title}>
			{#snippet actions()}
				{@render links?.()}
				{#if branchId}{@render primary?.()}{/if}
			{/snippet}
		</PageTitle>
		<!-- On desktop the sidebar already shows and changes this branch. -->
		{#if superadmin || adminRoles.length > 1}
			<div
				data-no-print
				class={['w-full max-w-64', branchId === session.currentBranchId && 'min-[1100px]:hidden']}
			>
				<BranchSwitcher {actor} {superadmin} allowAll={false} />
			</div>
		{/if}
		{#if loading}
			{#await loading}
				<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />
			{:then branch}
				{#key branch.id}{@render children(branch)}{/key}
			{:catch}
				<BlockError text={m.load_branch_error()} onretry={() => revision++} />
			{/await}
		{:else}
			<EmptyState text={m.choose_work_branch()} />
		{/if}
	</div>
{:else}
	<PageTitle title={m.page_not_found()} />
	<BlockError text={m.page_not_found_message()} />
{/if}
