<script lang="ts">
	import { page } from '$app/state';
	import BrandTile from '$lib/components/BrandTile.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';

	const missing = $derived(page.status === 404);
	const title = $derived(missing ? m.page_not_found() : m.error_unexpected());
</script>

<svelte:head><title>{title}</title></svelte:head>
<main
	class="density-member bg-surface mx-auto grid min-h-dvh max-w-sm content-center justify-items-start gap-4 px-4 py-10"
>
	<BrandTile height={40} />
	<h1>{title}</h1>
	<TextLink href="/" class={[buttonVariants({}), 'min-h-14 w-full']}>{m.back_home()}</TextLink>
</main>
