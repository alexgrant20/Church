<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { ApiError } from '$lib/api/api';
	import { session } from '$lib/api/session.svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import { m } from '$lib/paraglide/messages.js';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import BookingsTable from '$lib/features/event-setup/BookingsTable.svelte';
	import { staffEvent } from '$lib/features/event-setup/setup-api';
	let revision = $state(0);
	const pending = $derived.by(() => {
		void revision;
		return staffEvent(page.params.id ?? '');
	});
</script>

<svelte:head><title>{m.setup_bookings()}</title></svelte:head>
<div class="grid gap-4">
	{#await pending}
		<PageTitle title={m.setup_bookings()} />
		<SkeletonRows rows={3} columns={['1fr']} />
	{:then event}
		{#if canManageBranch(session.actor?.roles ?? [], event.branchId)}
			<a class="w-fit underline" href={resolve('/(admin)/event-setup/[id]', { id: event.id })}
				>{event.title}</a
			>
		{:else}
			<a class="w-fit underline" href={resolve('/event-setup')}>{m.nav_events()}</a>
		{/if}
		<PageTitle title={m.setup_bookings()} subtitle={event.title} />
		{#key event.id}<BookingsTable {event} />{/key}
	{:catch error}
		<PageTitle title={m.setup_bookings()} />
		{#if error instanceof ApiError && error.status === 404}<BlockError
				text={m.page_not_found_message()}
			/>
		{:else}<BlockError text={m.load_booking_error()} onretry={() => revision++} />{/if}
	{/await}
</div>
