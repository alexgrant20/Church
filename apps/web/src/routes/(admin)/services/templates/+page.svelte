<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { Button } from '$lib/components/ui/button';
	import TextLink from '$lib/components/TextLink.svelte';
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';
	import TemplateList from '$lib/features/schedule/TemplateList.svelte';

	let open = $state(false);
</script>

<svelte:head><title>{m.service_templates()}</title></svelte:head>

<BranchWorkspace title={m.service_templates()}>
	{#snippet actions()}<TextLink href="/services">{m.planning_grid()}</TextLink>{/snippet}
	{#snippet primary()}<Button onclick={() => (open = true)}>{m.new_template()}</Button>{/snippet}
	{#snippet children(branch)}<TemplateList branchId={branch.id} bind:open />{/snippet}
</BranchWorkspace>
