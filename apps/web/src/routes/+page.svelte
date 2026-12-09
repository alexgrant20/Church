<script lang="ts">
	import HomeDashboard from '$lib/features/worship/HomeDashboard.svelte';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.nav_home()}</title></svelte:head>
<PublicSession>
	{#snippet children(actor)}<HomeDashboard {actor} />{/snippet}
</PublicSession>
