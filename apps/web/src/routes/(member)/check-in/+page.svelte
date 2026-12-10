<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ChurchStep from '$lib/features/check-in/ChurchStep.svelte';
	import ServiceStep from '$lib/features/check-in/ServiceStep.svelte';
	import { m } from '$lib/paraglide/messages.js';

	const branch = $derived(page.url.searchParams.get('branch'));
	function choose(code: string) {
		localStorage.setItem('grii.checkInBranch', code);
		// resolve() cannot add a query string.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(resolve('/check-in') + '?' + new URLSearchParams({ branch: code }));
	}
</script>

<svelte:head><title>{m.check_in()}</title></svelte:head>
<section class="grid gap-3">
	<h1 class="text-2xl font-semibold">{m.check_in()}</h1>
	{#if branch}
		{#key branch}<ServiceStep code={branch} />{/key}
	{:else}<ChurchStep onchoose={choose} />{/if}
</section>
