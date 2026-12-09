<script lang="ts">
	import type { Snippet } from 'svelte';
	import BrandTile from '$lib/components/BrandTile.svelte';
	import BottomBar from '$lib/components/BottomBar.svelte';
	import ThemeSwitch from '$lib/components/ThemeSwitch.svelte';
	import { previewUrl } from './sample';

	let {
		title,
		signedIn = true,
		pathname = '/',
		actions,
		children
	}: {
		title: string;
		signedIn?: boolean;
		pathname?: string;
		actions?: Snippet;
		children: Snippet;
	} = $props();

	function linkFor(href: string) {
		if (href === '/') return previewUrl(signedIn ? 'member-home' : 'guest-home');
		if (href === '/worship') return previewUrl('worship');
		if (href === '/me') return previewUrl('me');
		return href;
	}
</script>

<div class="density-member bg-surface preview-member flex min-w-0 flex-col">
	<header data-no-print class="bg-ground border-border border-b">
		<div class="mx-auto flex min-h-12 w-full max-w-160 flex-wrap items-center gap-2 px-4 py-1">
			<BrandTile height={40} />
			<p class="min-w-20 flex-1 text-[0.9375rem] font-semibold wrap-anywhere">{title}</p>
			<ThemeSwitch />
			{@render actions?.()}
		</div>
	</header>
	<div class="preview-member-content mx-auto w-full max-w-160 flex-1 px-4 py-5 sm:py-7">
		{@render children()}
	</div>
	<BottomBar {signedIn} {pathname} {linkFor} />
</div>
