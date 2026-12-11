<script lang="ts">
	import { page } from '$app/state';
	import { m } from '$lib/paraglide/messages.js';
	import { session } from '$lib/api/session.svelte';
	import { canManageBranch } from '$lib/api/staff-access';
	import { ApiError, call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import EventEditor from '$lib/features/event-setup/EventEditor.svelte';
	import { eventApi, staffEvent } from '$lib/features/event-setup/setup-api';

	let revision = $state(0);
	async function load(id: string) {
		const event = await staffEvent(id);
		if (!canManageBranch(session.actor?.roles ?? [], event.branchId)) {
			throw new ApiError(404, 'error_not_found');
		}
		const bookingPage = await call(eventApi(id).bookings.get({ query: { limit: 1 } }));
		return { event, hasBookings: bookingPage.counts.all > 0 };
	}
	const pending = $derived.by(() => {
		void revision;
		return load(page.params.id ?? '');
	});
</script>

<svelte:head><title>{m.nav_events()}</title></svelte:head>
{#await pending}
	<PageTitle title={m.nav_events()} />
	<SkeletonRows rows={4} columns={['1fr']} />
{:then { event, hasBookings }}
	{#key event.id}<EventEditor initial={event} {hasBookings} />{/key}
{:catch error}
	<PageTitle title={m.nav_events()} />
	{#if error instanceof ApiError && error.status === 404}
		<BlockError text={m.page_not_found_message()} />
	{:else}
		<BlockError text={m.load_event_error()} onretry={() => revision++} />
	{/if}
{/await}
