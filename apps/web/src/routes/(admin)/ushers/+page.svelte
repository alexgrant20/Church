<script lang="ts">
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';
	import UshersList from '$lib/features/staff/UshersList.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from '$lib/components/ui/button';

	let open = $state(false);
</script>

<svelte:head><title>{m.ushers()}</title></svelte:head>
<BranchWorkspace title={m.ushers()}>
	{#snippet primary()}<Button onclick={() => (open = true)}>{m.add_usher()}</Button>{/snippet}
	{#snippet children(branch)}<UshersList branchId={branch.id} bind:open />{/snippet}
</BranchWorkspace>
