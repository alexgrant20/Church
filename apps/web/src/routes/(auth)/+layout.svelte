<script lang="ts">
	import LanguageSwitch from '$lib/components/LanguageSwitch.svelte';
	import BrandTile from '$lib/components/BrandTile.svelte';
	import { asset } from '$app/paths';
	import { m } from '$lib/paraglide/messages.js';
	let { children } = $props();
</script>

<main
	class="density-member bg-surface grid min-h-dvh content-start min-[641px]:grid-cols-[2fr_3fr] min-[641px]:content-stretch"
>
	<div class="hidden items-center justify-center bg-[#8c0001] p-8 min-[641px]:flex">
		<img src={asset('/brand/grii-logo-source.png')} alt={m.brand_name()} class="w-36 max-w-full" />
	</div>
	<div class="flex items-center justify-between px-4 pt-6 min-[641px]:hidden">
		<BrandTile height={40} /><LanguageSwitch />
	</div>
	<div class="relative grid min-w-0 items-center px-4 py-10 min-[641px]:p-10">
		<div class="absolute top-4 right-4 hidden min-[641px]:block"><LanguageSwitch /></div>
		<div class="mx-auto w-full max-w-sm">{@render children()}</div>
	</div>
</main>
