<script lang="ts">
	import type { CheckInPerson } from '@grii/shared';
	import ConfirmAction from '$lib/components/ConfirmAction.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';

	let {
		person,
		checkedIn,
		busy,
		failed,
		onaction
	}: {
		person: CheckInPerson;
		checkedIn: boolean;
		busy: boolean;
		failed: boolean;
		onaction: (action: 'person' | 'family' | 'undo') => Promise<void>;
	} = $props();
	let confirm = $state(false);
	let action = $state<HTMLButtonElement | null>(null);
	const number = $derived(new Intl.NumberFormat(getLocale()));
</script>

<li class="grid min-w-0 gap-2 py-3">
	<div>
		<p class="font-semibold wrap-anywhere">{person.fullName}</p>
		<small class="text-muted wrap-anywhere"
			>{m.door_person_context({
				age: number.format(person.age),
				branch: person.homeBranchName
			})}</small
		>
	</div>
	<div class="flex flex-wrap gap-2">
		<Button
			variant="secondary"
			bind:ref={action}
			aria-disabled={busy}
			onclick={() => {
				if (busy) return;
				if (checkedIn) confirm = true;
				else void onaction('person');
			}}>{checkedIn ? m.undo() : m.check_in()}</Button
		>
		{#if person.householdSize > 1}
			<Button variant="tertiary" aria-disabled={busy} onclick={() => void onaction('family')}
				>{m.door_family({ count: number.format(person.householdSize) })}</Button
			>
		{/if}
	</div>
	{#if failed}<p role="alert" class="text-negative">{m.check_in_save_error()}</p>{/if}
	<ConfirmAction
		bind:open={confirm}
		title={m.door_undo_title({ name: person.fullName })}
		label={m.undo()}
		dismiss={m.keep_check_in()}
		density="member"
		run={async () => {
			await onaction('undo');
			requestAnimationFrame(() => action?.focus());
		}}
	/>
</li>
