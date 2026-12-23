<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { ApiError } from '$lib/api/api';
	import { session } from '$lib/api/session.svelte';
	import { signOut } from '$lib/api/sign-out';
	import { canUseDoor } from '$lib/api/staff-access';
	import BlockError from '$lib/components/BlockError.svelte';
	import BrandTile from '$lib/components/BrandTile.svelte';
	import LanguageSwitch from '$lib/components/LanguageSwitch.svelte';
	import ThemeSwitch from '$lib/components/ThemeSwitch.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { m } from '$lib/paraglide/messages.js';

	let { children }: { children: Snippet } = $props();
	let failed = $state(false);
	async function load() {
		failed = false;
		try {
			await session.load();
		} catch (error) {
			failed = !(error instanceof ApiError && error.status === 401);
		}
	}
	onMount(() => {
		if (!session.actor) void load();
	});
</script>

<div class="density-member bg-surface min-h-dvh">
	<header class="border-border bg-ground border-b">
		<div class="mx-auto flex min-h-12 max-w-160 flex-wrap items-center gap-x-1 gap-y-2 px-4 py-1">
			<BrandTile height={40} />
			<span class="flex-1 text-[0.9375rem] font-semibold">{m.door()}</span>
			<LanguageSwitch />
			<ThemeSwitch />
			{#if session.actor}<Button variant="tertiary" onclick={signOut}>{m.sign_out()}</Button>{/if}
		</div>
	</header>
	<main class="mx-auto max-w-160 px-4 py-4">
		{#if session.actor}
			{#if canUseDoor(session.actor.roles)}{@render children()}
			{:else}<BlockError text={m.page_not_found_message()} />{/if}
		{:else if failed}<BlockError text={m.check_in_load_error()} onretry={load} />
		{:else}<Skeleton class="h-12 w-2/3" />{/if}
	</main>
</div>
