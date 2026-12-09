<script lang="ts">
	import type { Snippet } from 'svelte';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import PencilLine from '@lucide/svelte/icons/pencil-line';
	import { m } from '$lib/paraglide/messages.js';
	import BrandTile from '$lib/components/BrandTile.svelte';
	import ThemeSwitch from '$lib/components/ThemeSwitch.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import PhoneMenu from '$lib/components/PhoneMenu.svelte';
	import Avatar from '$lib/components/Avatar.svelte';
	import { church, pastor, member, previewUrl, type Screen } from './sample';

	let { screen, title, children }: { screen: Screen; title: string; children: Snippet } = $props();
	const staffLinks = [
		{ screen: 'planning-grid', label: m.planning_grid(), icon: CalendarDays },
		{ screen: 'my-services', label: m.my_services(), icon: BookOpen },
		{ screen: 'sermon-editor', label: m.sermon_editor(), icon: PencilLine }
	] as const;
	const planning = $derived(screen === 'planning-grid');
</script>

{#snippet navigation(close?: () => void)}
	<p class="border-border border-b px-2 pb-3 font-semibold">{church}</p>
	<nav aria-label={m.sample_staff_navigation()} class="grid gap-1">
		{#each staffLinks as item (item.screen)}
			<TextLink
				href={previewUrl(item.screen)}
				onclick={close}
				aria-current={item.screen === screen ? 'page' : undefined}
				class={[
					'hover:bg-raised flex min-h-[2.125rem] items-center gap-2 rounded-md px-2 py-1 no-underline',
					item.screen === screen && 'bg-active font-semibold'
				]}
			>
				<item.icon class="text-muted size-4 shrink-0" aria-hidden="true" />
				{item.label}
			</TextLink>
		{/each}
	</nav>
{/snippet}

<div class="preview-staff bg-ground min-w-0">
	<aside data-no-print class="preview-staff-sidebar flex min-w-0 flex-col gap-4 p-2">
		<BrandTile height={56} />
		{@render navigation()}
		<div class="border-border mt-auto flex items-center gap-2 border-t p-2">
			<Avatar name={planning ? member : pastor.name} size={32} />
			<div class="min-w-0 wrap-anywhere">
				<p class="font-medium">{planning ? member : pastor.name}</p>
				<p class="text-muted text-xs">
					{planning ? m.sample_staff_role() : m.sample_pastor_role()}
				</p>
			</div>
		</div>
	</aside>
	<header data-no-print class="preview-staff-top flex min-h-12 items-center justify-end gap-2 px-2">
		<div class="preview-staff-mobile flex min-w-0 flex-1 items-center gap-2">
			<BrandTile height={40} />
			<p class="min-w-0 font-semibold wrap-anywhere">{title}</p>
		</div>
		<ThemeSwitch />
		<div class="preview-staff-mobile">
			<PhoneMenu>{#snippet children(close)}{@render navigation(close)}{/snippet}</PhoneMenu>
		</div>
	</header>
	<div class="preview-staff-sheet bg-surface min-w-0 p-4">
		{@render children()}
	</div>
</div>
