<script lang="ts">
	import { page } from '$app/state';
	import DoorScreen from '$lib/features/check-in/DoorScreen.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.door()}</title></svelte:head>
{#key page.url.searchParams.get('serviceId')}
	<DoorScreen serviceId={page.url.searchParams.get('serviceId')} />
{/key}
