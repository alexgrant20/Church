<script lang="ts">
	import { api, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import DoorHeader from './DoorHeader.svelte';
	import DoorSearch from './DoorSearch.svelte';
	import CounterPicker from './CounterPicker.svelte';
	import EventSessionPicker from './EventSessionPicker.svelte';

	let { serviceId }: { serviceId: string | null } = $props();
	let refreshCounts = $state(0);
	let retry = $state(0);
	const services = $derived.by(() => {
		void retry;
		return call(api.door.services.get());
	});
</script>

<section class="grid gap-3">
	{#await services}
		<h1 class="text-2xl font-semibold">{m.door()}</h1>
		<SkeletonRows rows={2} columns={['minmax(0, 1fr)']} />
	{:then items}
		{@const service = items.find(({ id }) => id === serviceId)}
		{#if service}
			<h1 class="text-2xl font-semibold wrap-anywhere">{service.name}</h1>
			<TextLink href="/door" class="inline-flex min-h-12 items-center"
				>{m.choose_check_in_service()}</TextLink
			>
			<DoorHeader {service} revision={refreshCounts} />
			<DoorSearch serviceId={service.id} ondone={() => refreshCounts++} />
		{:else}
			<h1 class="text-2xl font-semibold">{m.choose_check_in_service()}</h1>
			{#if serviceId}<p role="alert">{m.door_service_closed()}</p>{/if}
			{#if items.length}
				<ul class="grid list-none gap-2 p-0">
					{#each items as item (item.id)}
						<li>
							<TextLink
								href={'/door?' + new URLSearchParams({ serviceId: item.id })}
								class={[
									buttonVariants({ variant: 'secondary' }),
									'min-h-12 w-full whitespace-normal no-underline'
								]}>{m.door_service_option({ name: item.name, branch: item.branchName })}</TextLink
							>
						</li>
					{/each}
				</ul>
			{:else}<EmptyState text={m.door_no_services()} />{/if}
			<EventSessionPicker />
			<CounterPicker />
			<TextLink href="/door/takings" class="inline-flex min-h-12 items-center"
				>{m.counter_takings()}</TextLink
			>
		{/if}
	{:catch}<BlockError text={m.check_in_load_error()} onretry={() => retry++} />{/await}
</section>
