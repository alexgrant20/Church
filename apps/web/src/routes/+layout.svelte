<script lang="ts" module>
	import { page } from '$app/state';
	import { getLocale, overwriteGetLocale } from '$lib/paraglide/runtime.js';
	import { screenLocale } from '$lib/utils/locale';
	import { locale } from '$lib/utils/locale.svelte';

	// Reading state here makes every text on screen follow a change without a reload.
	overwriteGetLocale(() => screenLocale(locale.chosen, page.route.id));
</script>

<script lang="ts">
	import '../app.css';
	import { Toaster } from '$lib/components/ui/sonner';

	let { children } = $props();
	$effect(() => {
		document.documentElement.lang = getLocale();
	});
</script>

{@render children()}
<Toaster />
