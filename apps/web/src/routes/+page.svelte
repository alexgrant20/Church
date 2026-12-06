<script lang="ts">
	import '@fontsource/ibm-plex-sans/600.css';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head>
	<title>{m.app_name()}</title>
</svelte:head>

<main>
	<h1>{m.app_name()}</h1>
</main>

<style>
	h1 {
		font:
			600 1.375rem/1.5 'IBM Plex Sans',
			sans-serif;
	}
</style>
