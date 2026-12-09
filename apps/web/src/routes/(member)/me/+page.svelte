<script lang="ts">
	import { session } from '$lib/api/session.svelte';
	import MeScreen from '$lib/features/member/MeScreen.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.nav_me()}</title></svelte:head>
{#if session.actor}<MeScreen actor={session.actor} />{/if}
