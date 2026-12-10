<script lang="ts">
	import MyBookings from '$lib/features/booking/MyBookings.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.my_bookings()}</title></svelte:head>
<MyBookings />
