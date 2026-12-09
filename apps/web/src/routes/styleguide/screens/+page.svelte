<script lang="ts">
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages.js';
	import TextLink from '$lib/components/TextLink.svelte';
	import HomePreview from './HomePreview.svelte';
	import MemberLists from './MemberLists.svelte';
	import PublicPreview from './PublicPreview.svelte';
	import PlanningPreview from './PlanningPreview.svelte';
	import PastorPreview from './PastorPreview.svelte';
	import { screens, screenLabels, type Screen } from './sample';
	import './screens.css';

	const selected = $derived(page.url.searchParams.get('screen') as Screen | null);
	const show = $derived(selected && Object.hasOwn(screenLabels, selected) ? [selected] : screens);
	const stress = $derived(page.url.searchParams.get('stress') === '1');
</script>

<svelte:head
	><title
		>{selected && Object.hasOwn(screenLabels, selected)
			? screenLabels[selected]()
			: m.design_gallery()}</title
	></svelte:head
>

<main
	class="preview-gallery"
	class:isolated={show.length === 1}
	class:print-preview={show.length === 1 && (selected === 'bulletin' || selected === 'summary')}
>
	{#if show.length > 1}
		<header data-no-print class="mx-auto grid max-w-5xl gap-3 px-4 py-6">
			<h1 class="text-[1.375rem] font-semibold">{m.design_gallery()}</h1>
			<nav aria-label={m.on_this_page()} class="flex flex-wrap gap-x-4 gap-y-1">
				{#each screens as screen (screen)}
					<TextLink href={'#' + screen} class="inline-flex min-h-8 items-center"
						>{screenLabels[screen]()}</TextLink
					>
				{/each}
			</nav>
		</header>
	{/if}
	{#each show as screen (screen)}
		<section id={screen} aria-label={screenLabels[screen]()} class="preview-screen min-w-0">
			{#if screen === 'member-home' || screen === 'guest-home'}
				<HomePreview guest={screen === 'guest-home'} isolated={show.length === 1} />
			{:else if screen === 'worship' || screen === 'me'}
				<MemberLists {screen} />
			{:else if screen === 'bulletin' || screen === 'summary'}
				<PublicPreview {screen} {stress} />
			{:else if screen === 'planning-grid'}
				<PlanningPreview />
			{:else}
				<PastorPreview {screen} />
			{/if}
		</section>
	{/each}
</main>
