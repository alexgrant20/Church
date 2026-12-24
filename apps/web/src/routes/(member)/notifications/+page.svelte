<script lang="ts">
	import NotificationList from '$lib/features/notifications/NotificationList.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.notifications()}</title></svelte:head>
<div class="grid gap-3">
	<h1 class="text-2xl font-semibold">{m.notifications()}</h1>
	<NotificationList />
</div>
