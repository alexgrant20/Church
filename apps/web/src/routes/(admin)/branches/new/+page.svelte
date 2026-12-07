<script lang="ts">
	import BranchForm from '$lib/features/branches/BranchForm.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.add_branch()}</title></svelte:head>
<PageTitle title={m.add_branch()} />
<BranchForm />
