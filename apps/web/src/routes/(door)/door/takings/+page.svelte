<script lang="ts">
	import TakingsCard from '$lib/features/check-in/TakingsCard.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.counter_takings()}</title></svelte:head>
<TakingsCard />
