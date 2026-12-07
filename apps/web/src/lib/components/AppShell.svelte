<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { api, ApiError, call } from '$lib/api/api';
	import { fieldError } from '$lib/utils/field-error';
	import { session, type Me } from '$lib/api/session.svelte';
	import Sidebar from './Sidebar.svelte';
	import TopBar from './TopBar.svelte';
	import { staffSections } from './staff-sections';
	import { toast } from './ui/sonner';

	let { actor, children }: { actor: Me; children: Snippet } = $props();
	const desktop = new MediaQuery('min-width: 1100px');
	const superadmin = $derived(actor.roles.some(({ role }) => role === 'superadmin'));
	const sections = $derived(staffSections(superadmin));
	const active = $derived(
		sections.find(
			({ href }) => page.url.pathname === href || page.url.pathname.startsWith(href + '/')
		) ?? sections[0]
	);
	let signingOut = $state(false);

	async function logout() {
		if (signingOut) return;
		signingOut = true;
		try {
			await call(api.auth.logout.post());
			session.clear();
			await goto(resolve('/login'));
		} catch (error) {
			if (!(error instanceof ApiError && error.status === 401))
				toast.error(fieldError(error instanceof ApiError ? error.code : 'error_unexpected'));
		} finally {
			signingOut = false;
		}
	}
</script>

{#snippet sidebar(onnavigate?: () => void)}
	<Sidebar
		{actor}
		{superadmin}
		{sections}
		active={active.href}
		desktop={desktop.current}
		{signingOut}
		{logout}
		{onnavigate}
	/>
{/snippet}

<div class="frame" class:desktop={desktop.current}>
	{#if desktop.current}<aside>{@render sidebar()}</aside>{/if}
	<TopBar desktop={desktop.current} title={active.label} {signingOut} {logout} children={sidebar} />
	<main>{@render children()}</main>
</div>

<style>
	.frame {
		display: grid;
		height: 100dvh;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto minmax(0, 1fr);
		background: var(--ground);
	}
	.desktop {
		grid-template-columns: 14.25rem minmax(0, 1fr);
		padding: 0 0.5rem 0.5rem 0;
	}
	aside {
		grid-row: span 2;
		overflow-y: auto;
	}
	main {
		min-width: 0;
		overflow: auto;
		padding: 1rem;
		background: var(--surface);
	}
	.desktop main {
		padding: 1.5rem;
		border: 1px solid var(--border);
		border-radius: 1rem;
	}
</style>
