<script lang="ts">
	import { page } from '$app/state';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import BulletinScreen from '$lib/features/worship/BulletinScreen.svelte';
</script>

<PublicSession>
	{#snippet children(actor)}
		<BulletinScreen {actor} code={page.params.code!} />
	{/snippet}
</PublicSession>
