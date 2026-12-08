<script lang="ts">
	import type { Snippet } from 'svelte';
	import { signOut } from '$lib/api/sign-out';
	import { m } from '$lib/paraglide/messages.js';
	import BrandTile from './BrandTile.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';
	import { Button } from './ui/button';

	let { title, signedIn, children }: { title: string; signedIn: boolean; children: Snippet } =
		$props();
	let signingOut = $state(false);

	async function logout() {
		if (signingOut) return;
		signingOut = true;
		await signOut();
		signingOut = false;
	}
</script>

<!-- Phase 1 has one member destination, so the bottom bar waits for Home, Worship and Events. -->
<div class="density-member bg-surface min-h-dvh">
	<header class="bg-ground flex min-h-12 min-w-0 items-center gap-2 px-4">
		<BrandTile height={40} />
		<span class="min-w-0 flex-1 font-semibold wrap-anywhere">{title}</span>
		<ThemeSwitch />
		{#if signedIn}
			<Button variant="tertiary" loading={signingOut} disabled={signingOut} onclick={logout}
				>{m.sign_out()}</Button
			>
		{/if}
	</header>
	<main class="mx-auto w-full max-w-160 px-4 py-6">{@render children()}</main>
</div>
