<script lang="ts">
	import { session } from '$lib/api/session.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { getBranch } from '$lib/features/branches/branch';
	import MyServiceList from '$lib/features/schedule/MyServiceList.svelte';
	const pastor = $derived(session.actor?.roles.some(({ role }) => role === 'pastor'));
	let viewerZone = $state<string | null>(null);
	$effect(() => {
		const branchId = session.currentBranchId;
		const known = session.actor?.roles.find((role) => role.branchId === branchId)?.branchTimezone;
		let current = true;
		viewerZone = known ?? null;
		if (pastor && branchId && !known)
			void getBranch(branchId).then(
				(branch) => {
					if (current) viewerZone = branch.timezone;
				},
				() => {}
			);
		return () => {
			current = false;
		};
	});
</script>

<svelte:head><title>{m.my_services()}</title></svelte:head>

{#if pastor}
	<div class="grid gap-6">
		<PageTitle title={m.my_services()} />
		<MyServiceList when="upcoming" {viewerZone} />
		<MyServiceList when="past" {viewerZone} />
	</div>
{:else}
	<PageTitle title={m.page_not_found()} />
	<BlockError text={m.page_not_found_message()} />
{/if}
