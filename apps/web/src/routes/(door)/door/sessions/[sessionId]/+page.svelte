<script lang="ts">
	import { page } from '$app/state';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import SkeletonRows from '$lib/components/SkeletonRows.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import EventDoor from '$lib/features/check-in/EventDoor.svelte';
	import { getDoorSession } from '$lib/features/check-in/event-door-api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';

	let revision = $state(0);
	const pending = $derived.by(() => {
		void revision;
		return getDoorSession(page.params.sessionId ?? '');
	});
</script>

<svelte:head><title>{m.event_sessions()}</title></svelte:head>
{#await pending}<SkeletonRows rows={3} columns={['1fr']} />
{:then session}
	{#key session.id}<EventDoor {session} />{/key}
{:catch error}
	<TextLink href="/door" class="inline-flex min-h-12 items-center">{m.door()}</TextLink>
	<BlockError
		text={error instanceof ApiError ? fieldError(error.code) : m.check_in_load_error()}
		onretry={() => revision++}
	/>
{/await}
