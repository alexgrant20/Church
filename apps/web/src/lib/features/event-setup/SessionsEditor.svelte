<script lang="ts">
	import type { Currency } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import type { StaffEvent } from './setup-api';
	import PartsEditor from './PartsEditor.svelte';
	import { serviceClock, serviceDay } from '$lib/components/service-format';
	let {
		event,
		currency,
		saved,
		error
	}: {
		event: StaffEvent;
		currency: Currency;
		saved: () => void;
		error?: string;
	} = $props();
</script>

<PartsEditor
	eventId={event.id}
	{currency}
	timezone={event.timezone}
	kind="sessions"
	title={m.event_sessions()}
	addLabel={m.setup_add_session()}
	items={event.sessions}
	{saved}
	{error}
	subtitle={(item) =>
		m.history_dated({
			date: serviceDay(item.startsAt, event.timezone),
			time: serviceClock(item.startsAt, event.timezone)
		})}
/>
