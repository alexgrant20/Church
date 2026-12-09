<script lang="ts">
	import BranchPicker from '$lib/features/worship/BranchPicker.svelte';
	import HomeDashboard from '$lib/features/worship/HomeDashboard.svelte';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.choose_church()}</title></svelte:head>
<PublicSession guestsOnly>
	<HomeDashboard actor={null}>
		{#snippet picker()}<BranchPicker />{/snippet}
	</HomeDashboard>
</PublicSession>
