<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { m } from '$lib/paraglide/messages.js';
	import type { Currency } from '@grii/shared';
	import type { FieldErrors } from '$lib/utils/form';
	import { call } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import { eventApi, staffEvent, type StaffEvent } from './setup-api';
	import EventForm from './EventForm.svelte';
	import SessionsEditor from './SessionsEditor.svelte';
	import TicketTypesEditor from './TicketTypesEditor.svelte';
	import AddOnsEditor from './AddOnsEditor.svelte';
	import QuestionsEditor from './QuestionsEditor.svelte';
	import CoverField from './CoverField.svelte';
	import PublishBar from './PublishBar.svelte';

	let { initial, hasBookings }: { initial: StaffEvent; hasBookings: boolean } = $props();
	let updated = $state<StaffEvent>();
	let failed = $state(false);
	let errors = $state<FieldErrors>({});
	const event = $derived(updated ?? initial);
	const currency = $derived(event.currency as Currency);

	async function refresh() {
		failed = false;
		try {
			const [next, bookings] = await Promise.all([
				staffEvent(event.id),
				call(eventApi(event.id).bookings.get({ query: { limit: 1 } }))
			]);
			updated = next;
			hasBookings = bookings.counts.all > 0;
		} catch {
			failed = true;
		}
	}
</script>

<div class="grid max-w-4xl gap-4">
	<a class="w-fit underline" href={resolve('/event-setup')}>{m.nav_events()}</a>
	<PageTitle title={event.title}>
		{#snippet actions()}
			<a
				class="ui-button ui-secondary no-underline"
				href={resolve('/(admin)/event-setup/[id]/bookings', { id: event.id })}
				>{m.setup_bookings()}</a
			>
		{/snippet}
	</PageTitle>
	<div>
		<StatusPill
			tone={event.status === 'published' ? 'positive' : 'neutral'}
			label={event.status === 'published' ? m.service_published() : m.service_draft()}
		/>
	</div>
	{#if failed}<BlockError text={m.load_event_error()} onretry={refresh} />{/if}
	<EventForm
		{event}
		branchId={event.branchId}
		timezone={event.timezone}
		bind:errors
		saved={refresh}
	/>
	<SessionsEditor {event} {currency} saved={refresh} error={errors.sessions} />
	<TicketTypesEditor
		{event}
		{currency}
		saved={refresh}
		warn={hasBookings}
		error={errors.ticketTypes}
	/>
	<AddOnsEditor {event} {currency} saved={refresh} />
	<QuestionsEditor {event} {currency} saved={refresh} />
	<CoverField {event} saved={refresh} />
	<PublishBar {event} bind:errors saved={refresh} removed={() => goto(resolve('/event-setup'))} />
</div>
