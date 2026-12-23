<script lang="ts">
	import Globe from '@lucide/svelte/icons/globe';
	import { page } from '$app/state';
	import { chooseLocale } from '$lib/api/choose-locale';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale, locales } from '$lib/paraglide/runtime.js';
	import { localeNames, offeredOn } from '$lib/utils/locale';
	import { buttonVariants } from './ui/button';
	import * as Menu from './ui/dropdown-menu';

	const offered = $derived(locales.filter((locale) => offeredOn(page.route.id, locale)));
</script>

<Menu.Root>
	<Menu.Trigger class={buttonVariants({ variant: 'tertiary' })}>
		<Globe class="size-4" aria-hidden="true" />
		{localeNames[getLocale()].short}<span class="sr-only">{m.language()}</span>
	</Menu.Trigger>
	<Menu.Content align="end">
		{#each offered as locale (locale)}
			<Menu.Item
				lang={locale}
				class={['min-h-12 px-3', locale === getLocale() && 'font-semibold']}
				onSelect={() => chooseLocale(locale)}>{localeNames[locale].name}</Menu.Item
			>
		{/each}
	</Menu.Content>
</Menu.Root>
