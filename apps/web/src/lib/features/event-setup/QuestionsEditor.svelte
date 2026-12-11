<script lang="ts">
	import type { Currency } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import type { StaffEvent } from './setup-api';
	import PartsEditor from './PartsEditor.svelte';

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
	kind="questions"
	title={m.booking_questions()}
	addLabel={m.setup_add_question()}
	items={event.questions}
	{saved}
	{error}
/>
