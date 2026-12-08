<script lang="ts">
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import HouseholdCard from '$lib/features/member/HouseholdCard.svelte';
	import { getMyHousehold } from '$lib/features/member/member';
	import TextLink from '$lib/components/TextLink.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let household = $state(getMyHousehold());
</script>

<svelte:head><title>{m.my_household()}</title></svelte:head>
<PageTitle title={m.my_household()} />
{#await household}
	<div role="status" aria-label={m.loading()} class="mt-6 grid gap-3">
		{#each { length: 3 }, i (i)}<Skeleton class="h-24 w-full rounded-xl" />{/each}
	</div>
{:then { people, canAdd }}
	<ul class="mt-6 grid list-none gap-3 p-0">
		{#each people as person (person.id)}<HouseholdCard {person} />{/each}
	</ul>
	{#if canAdd}
		<TextLink href="/me/add" class={[buttonVariants({}), 'mt-6 min-h-14 w-full']}
			>{m.add_a_person()}</TextLink
		>
	{/if}
{:catch}
	<BlockError text={m.load_household_error()} onretry={() => (household = getMyHousehold())} />
{/await}
