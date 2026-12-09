<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import TextLink from '$lib/components/TextLink.svelte';
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';
	import ServicePlanning from '$lib/features/schedule/ServicePlanning.svelte';
</script>

<svelte:head><title>{m.planning_grid()}</title></svelte:head>

<BranchWorkspace title={m.planning_grid()}>
	{#snippet actions()}<TextLink href="/services/templates">{m.service_templates()}</TextLink
		>{/snippet}
	{#snippet children(branch)}<ServicePlanning {branch} />{/snippet}
</BranchWorkspace>
