<script lang="ts">
	import type { Snippet } from 'svelte';
	import { base } from '$app/paths';
	import { page } from '$app/state';
	import { signOut } from '$lib/api/sign-out';
	import { m } from '$lib/paraglide/messages.js';
	import NotificationBell from '../features/notifications/NotificationBell.svelte';
	import TextLink from './TextLink.svelte';
	import { buttonVariants } from './ui/button';
	import BrandTile from './BrandTile.svelte';
	import BottomBar from './BottomBar.svelte';
	import LanguageSwitch from './LanguageSwitch.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';
	import { Button } from './ui/button';

	let {
		title,
		signedIn,
		changeChurch = false,
		showSignOut = false,
		pathname,
		children
	}: {
		title: string;
		signedIn: boolean;
		changeChurch?: boolean;
		showSignOut?: boolean;
		pathname?: string;
		children: Snippet;
	} = $props();
	let signingOut = $state(false);

	async function logout() {
		if (signingOut) return;
		signingOut = true;
		await signOut();
		signingOut = false;
	}
</script>

<div class="member-shell density-member bg-surface flex min-h-dvh flex-col">
	<header data-no-print class="bg-ground border-border border-b">
		<div
			class="mx-auto flex min-h-12 w-full max-w-160 flex-wrap items-center gap-x-1 gap-y-2 px-4 py-1"
		>
			<BrandTile height={40} />
			<span class="ml-1 min-w-20 flex-1 text-[0.9375rem] font-semibold wrap-anywhere">{title}</span>
			{#if signedIn}<NotificationBell />{/if}
			<LanguageSwitch />
			<ThemeSwitch />
			{#if changeChurch}
				<TextLink
					href={'/choose-church?next=' + page.url.pathname.slice(base.length)}
					class={[buttonVariants({ variant: 'tertiary' }), 'no-underline']}
					>{m.change_church()}</TextLink
				>
			{:else if signedIn && showSignOut}
				<Button variant="tertiary" loading={signingOut} disabled={signingOut} onclick={logout}
					>{m.sign_out()}</Button
				>
			{/if}
		</div>
	</header>
	<main class="mx-auto w-full max-w-160 min-w-0 flex-1 px-4 py-5 wrap-anywhere sm:py-7">
		{@render children()}
	</main>
	<div class="sticky bottom-0 z-10" data-no-print><BottomBar {signedIn} {pathname} /></div>
</div>
