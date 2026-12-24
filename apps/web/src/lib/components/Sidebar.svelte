<script lang="ts">
	import LogOut from '@lucide/svelte/icons/log-out';
	import { m } from '$lib/paraglide/messages.js';
	import { session, type Me } from '$lib/api/session.svelte';
	import BranchSwitcher from '../features/branches/BranchSwitcher.svelte';
	import { pending } from '../features/registrations/pending.svelte';
	import BrandTile from './BrandTile.svelte';
	import TextLink from './TextLink.svelte';
	import { Button } from './ui/button';
	import type { staffSections } from './staff-sections';

	let {
		actor,
		superadmin,
		sections,
		active,
		desktop,
		signingOut,
		logout,
		onnavigate
	}: {
		actor: Me;
		superadmin: boolean;
		sections: ReturnType<typeof staffSections>;
		active: string;
		desktop: boolean;
		signingOut: boolean;
		logout: () => void;
		onnavigate?: () => void;
	} = $props();
</script>

<div class="flex min-h-full flex-col gap-4 p-2">
	{#if desktop}<BrandTile height={56} />{/if}
	<div class="px-1">
		{#key session.branchRevision}<BranchSwitcher {actor} {superadmin} />{/key}
	</div>
	<nav aria-label={m.menu()} class="grid gap-1">
		{#each sections as section (section.href)}
			<TextLink
				href={section.href}
				aria-current={active === section.href ? 'page' : undefined}
				onclick={onnavigate}
				class="hover:bg-raised active:bg-active aria-[current=page]:bg-active flex min-h-[2.125rem] items-center gap-3 rounded-lg px-3 no-underline"
			>
				<section.icon class="text-muted size-4 shrink-0" aria-hidden="true" />
				{section.href === '/registrations' && pending.total
					? m.label_count({ label: section.label, count: pending.total })
					: section.label}
			</TextLink>
		{/each}
	</nav>
	<div
		class="border-border mt-auto flex flex-wrap items-center justify-between gap-1 border-t px-2 pt-2"
	>
		<span class="min-w-0 truncate font-medium" title={actor.fullName}>{actor.fullName}</span>
		<Button variant="tertiary" loading={signingOut} onclick={logout}
			><LogOut aria-hidden="true" />{m.sign_out()}</Button
		>
	</div>
</div>
