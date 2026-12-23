<script lang="ts">
	import type { BulletinHome } from '@grii/shared';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import HomeBlock from './HomeBlock.svelte';

	let {
		request,
		load
	}: { request: Promise<BulletinHome> | null; load: () => Promise<BulletinHome> } = $props();
</script>

<HomeBlock title={m.weekly_bulletin()} {request} {load} errorText={m.load_bulletin_error()}>
	{#snippet children({ branch, announcements })}
		{#if announcements.length}
			<ul class="divide-rule m-0 list-none divide-y p-0">
				{#each announcements as item (item.id)}<li class="py-2">{item.title}</li>{/each}
			</ul>
		{:else}<EmptyState text={m.no_bulletin_announcements()} />{/if}
		<TextLink
			href={'/bulletin/' + branch.code}
			class={[buttonVariants({ variant: 'secondary' }), 'min-h-14 w-full no-underline']}
			>{m.see_bulletin()}</TextLink
		>
	{/snippet}
</HomeBlock>
