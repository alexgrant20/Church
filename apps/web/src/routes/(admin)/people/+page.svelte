<script lang="ts">
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.people()}</title></svelte:head>
<PageTitle title={m.people()} />
