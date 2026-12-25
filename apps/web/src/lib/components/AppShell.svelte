<script lang="ts">
	import type { Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages.js';
	import { session, type Me } from '$lib/api/session.svelte';
	import { signOut } from '$lib/api/sign-out';
	import { pending } from '../features/registrations/pending.svelte';
	import { keepFresh } from '$lib/utils/keep-fresh.svelte';
	import Sidebar from './Sidebar.svelte';
	import TopBar from './TopBar.svelte';
	import { staffSections } from './staff-sections';

	let { actor, children }: { actor: Me; children: Snippet } = $props();
	const desktop = new MediaQuery('min-width: 1100px');
	const superadmin = $derived(actor.roles.some(({ role }) => role === 'superadmin'));
	const sections = $derived(staffSections(actor.roles, pending.total));
	const active = $derived(
		sections.find(({ href }) => page.url.pathname === href) ??
			sections.find(({ href }) => page.url.pathname.startsWith(href + '/')) ??
			sections[0]
	);
	let signingOut = $state(false);

	keepFresh(
		() => void pending.refresh(),
		() => session.currentBranchId
	);

	async function logout() {
		if (signingOut) return;
		signingOut = true;
		await signOut();
		signingOut = false;
	}
</script>

{#snippet sidebar(onnavigate?: () => void)}
	<Sidebar
		{actor}
		{superadmin}
		{sections}
		active={active?.href ?? ''}
		desktop={desktop.current}
		{signingOut}
		{logout}
		{onnavigate}
	/>
{/snippet}

<div class="frame" class:desktop={desktop.current}>
	{#if desktop.current}<aside data-no-print>{@render sidebar()}</aside>{/if}
	<TopBar
		desktop={desktop.current}
		title={page.route.id === '/(admin)/my-services/[id]'
			? m.sermon_editor()
			: (active?.label ?? '')}
		waiting={pending.total}
		{signingOut}
		{logout}
		children={sidebar}
	/>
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
	@media print {
		.frame {
			display: block;
			height: auto;
			padding: 0;
		}
		.frame main {
			overflow: visible;
			padding: 0;
			border: 0;
		}
	}
</style>
