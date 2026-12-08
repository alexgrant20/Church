<script lang="ts">
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.my_household()}</title></svelte:head>
<PageTitle title={m.my_household()} />
