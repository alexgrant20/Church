<script lang="ts">
	import AttendancePanel from '$lib/features/check-in/AttendancePanel.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import type { PageProps } from './$types';
	let { params }: PageProps = $props();
</script>

<svelte:head><title>{m.attendance()}</title></svelte:head>
{#key params.id}<AttendancePanel serviceId={params.id} />{/key}
