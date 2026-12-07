<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api, ApiError, call } from '$lib/api';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import { Button } from '$lib/components/ui/button';
	import { toast } from '$lib/components/ui/sonner';
	import { fieldError } from '$lib/field-error';
	import { m } from '$lib/paraglide/messages.js';
	import { session } from '$lib/session.svelte';

	let busy = $state(false);
	async function logout() {
		busy = true;
		try {
			await call(api.auth.logout.post());
			session.clear();
			await goto(resolve('/login'));
		} catch (error) {
			if (!(error instanceof ApiError && error.status === 401))
				toast.error(fieldError(error instanceof ApiError ? error.code : 'error_unexpected'));
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head><title>{m.people()}</title></svelte:head>
<main class="p-6">
	<PageTitle title={m.people()}>
		{#snippet actions()}<Button variant="secondary" loading={busy} onclick={logout}
				>{m.sign_out()}</Button
			>{/snippet}
	</PageTitle>
</main>
