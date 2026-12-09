<script lang="ts">
	import { page } from '$app/state';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import ServiceScreen from '$lib/features/worship/ServiceScreen.svelte';
</script>

<PublicSession>
	{#snippet children(actor)}
		<ServiceScreen {actor} id={page.params.id!} />
	{/snippet}
</PublicSession>
