<script lang="ts">
	import SettingsForm from '$lib/features/settings/SettingsForm.svelte';
	import SettingsScope from '$lib/features/settings/SettingsScope.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.settings()}</title></svelte:head>
<SettingsScope title={m.settings()}>
	{#snippet children(branch)}<SettingsForm branchId={branch?.id ?? null} />{/snippet}
</SettingsScope>
