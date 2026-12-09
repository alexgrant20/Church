<script lang="ts">
	import { onDestroy } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import type { Me } from '$lib/api/session.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import BlockError from '$lib/components/BlockError.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import HouseholdCard from './HouseholdCard.svelte';
	import MePhoto from './MePhoto.svelte';
	import { getMyHousehold, type HouseholdPerson } from './member';

	let { actor }: { actor: Me } = $props();
	let household = $state(getMyHousehold());
	const previews = new SvelteMap<string, string | null>();
	const profileHeading = $props.id();

	function refresh() {
		household = getMyHousehold();
	}

	function photoFor(person: Pick<HouseholdPerson, 'id' | 'photoUrl'>) {
		return previews.has(person.id) ? (previews.get(person.id) ?? null) : person.photoUrl;
	}

	function setPhoto(id: string, photo: Blob | null) {
		const current = previews.get(id);
		if (current) URL.revokeObjectURL(current);
		previews.set(id, photo ? URL.createObjectURL(photo) : null);
	}

	onDestroy(() => {
		for (const url of previews.values()) if (url) URL.revokeObjectURL(url);
	});
</script>

<div class="grid gap-5">
	<h1 class="text-2xl font-semibold">{m.nav_me()}</h1>
	<section
		aria-labelledby={profileHeading}
		class="border-border grid min-w-0 gap-4 rounded-xl border p-4"
	>
		<h2 id={profileHeading} class="font-semibold">{m.profile()}</h2>
		{#await household}
			<SkeletonRows rows={2} columns={['minmax(0, 1fr)']} />
		{:then { profile }}
			{@const src = photoFor(profile)}
			<div class="flex flex-wrap items-center gap-4">
				<Avatar name={profile.fullName} {src} size={96} />
				<div class="min-w-0 flex-1 basis-32">
					<p class="text-xl font-semibold">{profile.fullName}</p>
					<small class="text-muted">{actor.homeBranchName}</small>
				</div>
			</div>
			<MePhoto person={profile} {src} profile onChange={setPhoto} />
		{:catch}
			<BlockError text={m.load_profile_error()} onretry={refresh} />
		{/await}
	</section>
	<section class="grid min-w-0 gap-3">
		<h2 class="font-semibold">{m.my_household()}</h2>
		{#await household}
			<SkeletonRows rows={3} columns={['minmax(0, 1fr)']} />
		{:then firstPage}
			<InfiniteList
				resetKey={firstPage}
				key={(person: HouseholdPerson) => person.id}
				errorText={m.load_household_error()}
				load={async (cursor) => {
					const { people, nextCursor } = cursor ? await getMyHousehold(cursor) : firstPage;
					return { items: people, nextCursor };
				}}
			>
				{#snippet list(rows)}
					<ul
						class="border-border divide-rule m-0 list-none divide-y rounded-xl border px-4 empty:hidden"
					>
						{@render rows()}
					</ul>
				{/snippet}
				{#snippet row(person)}
					<HouseholdCard
						{person}
						self={person.id === actor.personId}
						src={photoFor(person)}
						onPhotoChange={setPhoto}
					/>
				{/snippet}
				{#snippet empty()}<EmptyState text={m.no_household_people()} />{/snippet}
			</InfiniteList>
			{#if firstPage.canAdd}
				<TextLink
					href="/me/add"
					class={[buttonVariants({ variant: 'secondary' }), 'min-h-12 w-full no-underline']}
				>
					{m.add_a_person()}
				</TextLink>
			{/if}
		{:catch}
			<BlockError text={m.load_household_error()} onretry={refresh} />
		{/await}
	</section>
</div>
