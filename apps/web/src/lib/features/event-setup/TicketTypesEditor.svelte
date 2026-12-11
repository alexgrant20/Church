<script lang="ts">
	import type { Currency } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import type { StaffEvent } from './setup-api';
	import PartsEditor from './PartsEditor.svelte';
	import { priceLabel } from './event-setup';
	let {
		event,
		currency,
		saved,
		warn,
		error
	}: {
		event: StaffEvent;
		currency: Currency;
		saved: () => void;
		error?: string;
		warn: boolean;
	} = $props();
</script>

<PartsEditor
	eventId={event.id}
	{currency}
	timezone={event.timezone}
	kind="ticket-types"
	title={m.event_tickets()}
	addLabel={m.setup_add_ticket()}
	items={event.ticketTypes}
	{saved}
	{error}
	{warn}
	subtitle={(item) => priceLabel(item, currency, event.timezone)}
/>
