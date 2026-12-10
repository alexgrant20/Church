<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Me } from '$lib/api/session.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import UpcomingEventsBlock from '$lib/features/events/UpcomingEventsBlock.svelte';
	import BulletinCard from './BulletinCard.svelte';
	import ChurchScreen from './ChurchScreen.svelte';
	import LatestSummaryCard from './LatestSummaryCard.svelte';
	import NextServiceBlock from './NextServiceBlock.svelte';

	let { actor, picker }: { actor: Me | null; picker?: Snippet } = $props();
</script>

<ChurchScreen {actor} chooseIfMissing={!picker}>
	{#snippet children(code, request, load)}
		<div class="grid gap-5">
			<h1 class="text-2xl font-semibold">{m.nav_home()}</h1>
			{#if code}
				{#key code}
					<NextServiceBlock {request} {load} member={!!actor} />
					<BulletinCard {request} {load} />
					<LatestSummaryCard {request} {load} />
					<UpcomingEventsBlock {code} />
				{/key}
			{/if}
		</div>
		{@render picker?.()}
	{/snippet}
</ChurchScreen>
