<script lang="ts">
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';
	import UshersList from '$lib/features/staff/UshersList.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.ushers()}</title></svelte:head>
<BranchWorkspace title={m.ushers()}>
	{#snippet children(branch)}<UshersList branchId={branch.id} />{/snippet}
</BranchWorkspace>
