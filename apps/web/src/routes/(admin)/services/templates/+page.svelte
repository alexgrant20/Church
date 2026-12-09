<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import TextLink from '$lib/components/TextLink.svelte';
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';
	import TemplateList from '$lib/features/schedule/TemplateList.svelte';
</script>

<svelte:head><title>{m.service_templates()}</title></svelte:head>

<BranchWorkspace title={m.service_templates()}>
	{#snippet actions()}<TextLink href="/services">{m.planning_grid()}</TextLink>{/snippet}
	{#snippet children(branch)}<TemplateList branchId={branch.id} />{/snippet}
</BranchWorkspace>
