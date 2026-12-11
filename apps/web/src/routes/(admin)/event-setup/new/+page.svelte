<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { m } from '$lib/paraglide/messages.js';
	import EventForm from '$lib/features/event-setup/EventForm.svelte';
	import BranchWorkspace from '$lib/features/schedule/BranchWorkspace.svelte';
</script>

<svelte:head><title>{m.setup_new()}</title></svelte:head>
<BranchWorkspace title={m.setup_new()}>
	{#snippet children(branch)}
		<div class="grid max-w-4xl gap-4">
			<a class="w-fit underline" href={resolve('/event-setup')}>{m.nav_events()}</a>
			<EventForm
				branchId={branch.id}
				timezone={branch.timezone}
				saved={(id) => goto(resolve('/(admin)/event-setup/[id]', { id }))}
			/>
		</div>
	{/snippet}
</BranchWorkspace>
