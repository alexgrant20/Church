<script lang="ts">
	import type { Snippet } from 'svelte';
	import CircleUserRound from '@lucide/svelte/icons/circle-user-round';
	import { m } from '$lib/paraglide/messages.js';
	import NotificationBell from '../features/notifications/NotificationBell.svelte';
	import BrandTile from './BrandTile.svelte';
	import PhoneMenu from './PhoneMenu.svelte';
	import LanguageSwitch from './LanguageSwitch.svelte';
	import ThemeSwitch from './ThemeSwitch.svelte';
	import * as Menu from './ui/dropdown-menu';

	let {
		desktop,
		title,
		waiting,
		signingOut,
		logout,
		children
	}: {
		desktop: boolean;
		title: string;
		waiting: number;
		signingOut: boolean;
		logout: () => void;
		children: Snippet<[() => void]>;
	} = $props();
</script>

<header
	data-no-print
	class="bg-ground flex min-h-12 min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 px-2 py-1"
>
	{#if !desktop}
		<BrandTile height={40} /><span class="min-w-12 flex-1 truncate font-semibold" {title}
			>{title}</span
		>
	{/if}
	<NotificationBell sheet />
	<LanguageSwitch />
	<ThemeSwitch />
	{#if desktop}
		<Menu.Root>
			<Menu.Trigger class="ui-icon-button" aria-label={m.account()} title={m.account()}
				><CircleUserRound aria-hidden="true" /></Menu.Trigger
			>
			<Menu.Content align="end"
				><Menu.Item disabled={signingOut} onSelect={logout}>{m.sign_out()}</Menu.Item></Menu.Content
			>
		</Menu.Root>
	{:else}
		<PhoneMenu {waiting} {children} />
	{/if}
</header>
