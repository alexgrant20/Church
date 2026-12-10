<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { serviceHours } from '$lib/components/service-format';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import FamilyCheckIn from './FamilyCheckIn.svelte';

	let { code }: { code: string } = $props();
	let retry = $state(0);
	let serviceId = $state('');
	let cardRetry = $state(0);
	const choices = $derived.by(() => {
		void retry;
		return Promise.all([
			call(api['check-in']({ branchCode: code }).services.get()),
			call(api['check-in'].branches.get({ query: { q: code } }))
		]);
	});
	function loadCard(id: string, revision: number) {
		void revision;
		return call(api.me['check-in'].services({ id }).get());
	}
</script>

<TextLink href="/check-in" class="inline-flex min-h-12 items-center">{m.choose_church()}</TextLink>
{#await choices}
	<SkeletonRows rows={2} columns={['minmax(0, 1fr)']} />
{:then [services, branches]}
	{@const branch = branches.items.find((item) => item.code === code)}
	{@const active =
		services.find((service) => service.id === serviceId) ??
		(services.length === 1 ? services[0] : undefined)}
	{#if !services.length}
		<EmptyState text={m.no_open_service({ branch: branch?.name ?? code })} />
	{:else if active}
		{#if services.length > 1}<Button variant="tertiary" onclick={() => (serviceId = '')}
				>{m.choose_check_in_service()}</Button
			>{/if}
		<h2 class="font-semibold">{active.name}</h2>
		<p class="text-muted tabular-nums">
			{serviceHours(active.startsAt, active.endsAt, active.timezone)}
		</p>
		{#await loadCard(active.id, cardRetry)}
			<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />
		{:then card}
			{#if card.open}<FamilyCheckIn
					{card}
					method="check_in_page"
					onDone={() => void goto(resolve('/'))}
				/>
			{:else}<EmptyState text={m.no_open_service({ branch: branch?.name ?? code })} />{/if}
		{:catch}<BlockError text={m.check_in_load_error()} onretry={() => cardRetry++} />{/await}
	{:else}
		<h2 class="font-semibold">{m.choose_check_in_service()}</h2>
		<ul class="grid list-none gap-2 p-0">
			{#each services as service (service.id)}
				<li>
					<Button
						variant="secondary"
						class="min-h-12 w-full whitespace-normal"
						onclick={() => (serviceId = service.id)}>{service.name}</Button
					>
				</li>
			{/each}
		</ul>
	{/if}
{:catch}<BlockError text={m.check_in_load_error()} onretry={() => retry++} />{/await}
