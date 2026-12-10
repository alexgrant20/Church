<script lang="ts">
	import PaymentAccounts from '$lib/features/settings/PaymentAccounts.svelte';
	import SettingsScope from '$lib/features/settings/SettingsScope.svelte';
	import { m } from '$lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.payment_accounts()}</title></svelte:head>
<SettingsScope title={m.payment_accounts()} superadminOnly>
	{#snippet children(branch)}<PaymentAccounts {branch} />{/snippet}
</SettingsScope>
