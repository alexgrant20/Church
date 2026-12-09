<script lang="ts">
	import ChurchScreen from '$lib/features/worship/ChurchScreen.svelte';
	import PublicSession from '$lib/features/worship/PublicSession.svelte';
	import ServiceList from '$lib/features/worship/ServiceList.svelte';
	import SummaryList from '$lib/features/worship/SummaryList.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.nav_worship()}</title></svelte:head>
<PublicSession>
	{#snippet children(actor)}
		<ChurchScreen {actor}>
			{#snippet children(code)}
				<div class="grid gap-5">
					<h1 class="text-2xl font-semibold">{m.nav_worship()}</h1>
					{#if code}<ServiceList {code} /><SummaryList {code} />{/if}
				</div>
			{/snippet}
		</ChurchScreen>
	{/snippet}
</PublicSession>
