<script lang="ts">
	import type { MemberServiceCheckIn } from '@grii/shared';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import { Button } from '$lib/components/ui/button';
	import { ApiError } from '$lib/api/api';
	import { toast } from '$lib/components/ui/sonner';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { checkIn, defaultSelection, type CheckInMethod } from './check-in';

	let {
		card,
		method,
		onDone
	}: { card: MemberServiceCheckIn; method: CheckInMethod; onDone: () => void | Promise<void> } =
		$props();
	let unchecked = $state<string[]>([]);
	let busy = $state(false);
	let problem = $state('');
	const remaining = $derived(defaultSelection(card.household));
	const selected = $derived(remaining.filter((id) => !unchecked.includes(id)));

	function toggle(id: string, checked: boolean) {
		unchecked = checked ? unchecked.filter((item) => item !== id) : [...unchecked, id];
	}

	async function save() {
		if (busy || !card.open || !selected.length) return;
		busy = true;
		problem = '';
		try {
			const result = await checkIn(card.service.id, selected, method);
			const count = result.checkedIn.length;
			toast.success(count ? m.people_checked_in({ count }) : m.checked_in());
			await onDone();
		} catch (error) {
			if (!(error instanceof ApiError) || error.status === 0 || error.status >= 500) {
				problem = m.check_in_save_error();
				return;
			}
			// The API refused (e.g. the window closed): retrying cannot help, so re-read the card.
			problem = fieldError(error.code);
			await onDone();
		} finally {
			busy = false;
		}
	}
</script>

{#if card.open}
	<ul class="divide-rule m-0 list-none divide-y p-0">
		{#each card.household as person (person.personId)}
			<li>
				{#if person.checkedIn}
					<div
						class="flex min-h-12 flex-wrap items-center justify-between gap-x-3 py-2 wrap-anywhere"
					>
						<span>{person.fullName}</span>
						<small class="text-muted">{m.checked_in()}</small>
					</div>
				{:else}
					<Checkbox
						class="min-h-12 py-2"
						label={person.fullName}
						disabled={busy}
						bind:checked={
							() => selected.includes(person.personId),
							(checked) => toggle(person.personId, checked)
						}
					/>
				{/if}
			</li>
		{/each}
	</ul>
	{#if problem}<p role="alert" class="text-negative">{problem}</p>{/if}
	<Button
		class="min-h-14 w-full whitespace-normal"
		onclick={save}
		loading={busy}
		disabled={!selected.length}
	>
		{remaining.length ? m.check_in() : m.checked_in()}
	</Button>
	{#if remaining.length && !selected.length}<p class="text-muted">
			{m.check_in_choose_people()}
		</p>{/if}
{/if}
