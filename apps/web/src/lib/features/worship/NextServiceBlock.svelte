<script lang="ts">
	import type { BulletinHome } from '@grii/shared';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import ServiceCard from '$lib/components/ServiceCard.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import HomeBlock from './HomeBlock.svelte';

	let {
		request,
		load
	}: { request: Promise<BulletinHome> | null; load: () => Promise<BulletinHome> } = $props();
</script>

<HomeBlock
	title={m.next_service()}
	{request}
	{load}
	errorText={m.load_public_services_error()}
	framed={false}
>
	{#snippet action()}
		<TextLink
			href="/worship"
			class="text-muted inline-flex min-h-12 w-fit items-center text-[0.9375rem]"
			>{m.see_all_services()}</TextLink
		>
	{/snippet}
	{#snippet children({ nextService })}
		{#if nextService}
			<ServiceCard service={nextService} timeZone={nextService.timezone} density="member" />
		{:else}
			<div class="border-border rounded-xl border px-4">
				<EmptyState text={m.no_services_this_week()} />
			</div>
		{/if}
	{/snippet}
</HomeBlock>
