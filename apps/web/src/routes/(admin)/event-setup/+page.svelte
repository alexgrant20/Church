<script lang="ts">
	import { resolve } from '$app/paths';
	import { session } from '$lib/api/session.svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import BranchSwitcher from '$lib/features/branches/BranchSwitcher.svelte';
	import EventList from '$lib/features/event-setup/EventList.svelte';

	const actor = $derived(session.actor);
	const roles = $derived(actor?.roles.filter(({ role }) => role !== 'usher') ?? []);
	const superadmin = $derived(roles.some(({ role }) => role === 'superadmin'));
	const branches = $derived(new Set(roles.map(({ branchId }) => branchId)));
	const branchId = $derived(
		superadmin || branches.has(session.currentBranchId)
			? session.currentBranchId
			: (roles[0]?.branchId ?? null)
	);
	const canManage = $derived(branchId !== null && canManageBranch(roles, branchId));
</script>

<svelte:head><title>{m.nav_events()}</title></svelte:head>
<div class="grid min-w-0 gap-4">
	<PageTitle title={m.nav_events()}>
		{#snippet actions()}
			{#if canManage}
				<a class={[buttonVariants({}), 'no-underline']} href={resolve('/event-setup/new')}
					>{m.setup_new()}</a
				>
			{/if}
		{/snippet}
	</PageTitle>
	{#if actor && (superadmin || branches.size > 1)}
		<div class={['w-full max-w-64', branchId === session.currentBranchId && 'min-[1100px]:hidden']}>
			<BranchSwitcher actor={{ ...actor, roles }} {superadmin} allowAll={false} />
		</div>
	{/if}
	{#if branchId}
		{#key branchId}<EventList {branchId} {canManage} />{/key}
	{:else}
		<EmptyState text={m.choose_work_branch()} />
	{/if}
</div>
