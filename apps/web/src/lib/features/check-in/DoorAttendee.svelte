<script lang="ts">
	import Checkbox from '$lib/components/Checkbox.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import type { DoorAttendee } from './event-door-api';

	let {
		person,
		enabled,
		picked,
		checked,
		disabled,
		toggle
	}: {
		person: DoorAttendee;
		enabled: boolean;
		picked: boolean;
		checked: boolean;
		disabled: boolean;
		toggle: (id: string, checked: boolean) => void;
	} = $props();
</script>

<li class="min-w-0 py-1 wrap-anywhere">
	{#if enabled}
		<Checkbox
			class="min-h-12"
			label={person.name}
			checked={checked || picked}
			disabled={checked || disabled}
			onchange={(event) => toggle(person.bookingPersonId, event.currentTarget.checked)}
		/>
	{:else}<p class="font-medium">{person.name}</p>{/if}
	<small class="text-muted"
		>{person.ticketTypeName}{#if checked}{' · ' + m.event_door_already_checked()}{/if}</small
	>
</li>
