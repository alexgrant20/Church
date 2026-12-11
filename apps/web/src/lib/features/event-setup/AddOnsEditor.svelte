<script lang="ts">
	import type { Currency } from '@grii/shared';
	import { m } from '$lib/paraglide/messages.js';
	import type { StaffEvent } from './setup-api';
	import PartsEditor from './PartsEditor.svelte';
	import { formatMoney } from '@grii/shared';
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
	kind="add-ons"
	title={m.setup_addons()}
	addLabel={m.setup_add_addon()}
	items={event.addOns}
	{saved}
	{error}
	subtitle={(item) => formatMoney(item.price, currency)}
/>
