<script lang="ts">
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages.js';
	import TextLink from './TextLink.svelte';
	import { bottomBarItems, isBottomBarActive } from './bottom-bar';

	let {
		signedIn,
		pathname,
		linkFor
	}: { signedIn: boolean; pathname?: string; linkFor?: (href: string) => string } = $props();
</script>

<nav
	data-no-print
	aria-label={m.member_navigation()}
	class="border-border bg-ground @container border-t"
>
	<div
		class="mx-auto grid min-h-[calc(4rem+env(safe-area-inset-bottom))] max-w-160 grid-cols-[repeat(4,minmax(min-content,1fr))] gap-2 px-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] @max-[21rem]:gap-1 @max-[21rem]:px-0.5"
	>
		{#each bottomBarItems(signedIn) as { href, label, icon: Icon } (href)}
			{@const current = isBottomBarActive(
				pathname ?? (page.url.pathname.slice(base.length) || '/'),
				href
			)}
			<TextLink
				href={linkFor?.(href) ?? href}
				aria-current={current ? 'page' : undefined}
				class={[
					'hover:bg-active flex min-h-12 flex-col items-center justify-center rounded-md px-1 text-center text-[0.9375rem] wrap-normal no-underline @max-[21rem]:justify-start @max-[21rem]:px-0 @max-[21rem]:py-1 @max-[21rem]:text-[min(0.9375rem,7cqi)]',
					current ? 'bg-active text-text font-semibold' : 'text-muted'
				]}
			>
				<Icon aria-hidden="true" class="size-6 shrink-0" />
				{label}
			</TextLink>
		{/each}
	</div>
</nav>
