<script lang="ts">
	import { loginRequestInput, type CheckInPerson, type EventDetail } from '@grii/shared';
	import BlockError from '$lib/components/BlockError.svelte';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import type { FieldErrors } from '$lib/utils/form';
	import { trackBookingField } from './booking-fields';
	import type { Draft } from './booking';
	import { counterRegister } from './counter-api';

	let {
		draft = $bindable(),
		event,
		errors
	}: { draft: Draft; event: EventDetail; errors: FieldErrors } = $props();
	const track = trackBookingField();
	let query = $state('');
	let search = $state('');
	const atLimit = $derived(draft.people.length >= event.maxPeoplePerBooking);
	const guests = $derived(draft.people.some(({ personId }) => !personId));
	const selected = $derived(draft.people.filter(({ personId }) => !!personId));
	const key = $derived([draft.sessionId, search]);
	const searchable = $derived(
		loginRequestInput.shape.memberId.safeParse(search).success ||
			(search.match(/\p{L}/gu)?.length ?? 0) >= 3
	);
	$effect(() => {
		const term = query.trim();
		const timer = setTimeout(() => (search = term), 250);
		return () => clearTimeout(timer);
	});
	function remove(id: string) {
		draft.people = draft.people.filter(({ personId }) => personId !== id);
	}
	function toggle(person: CheckInPerson, checked: boolean) {
		if (!checked) return remove(person.personId);
		if (atLimit) return;
		draft.people.push({
			key: person.personId,
			personId: person.personId,
			displayName: person.fullName,
			sessionAge: person.age,
			ticketTypeId: '',
			addOns: [],
			answers: []
		});
	}
</script>

{#if draft.sessionId}
	<TextField type="search" label={m.counter_search()} bind:value={query} />
	{#if searchable}
		<InfiniteList
			load={(cursor) => counterRegister(event.id, draft.sessionId, search, cursor)}
			key={(person) => person.personId}
			resetKey={key}
			errorText={m.check_in_load_error()}
		>
			{#snippet list(rows)}<ul class="divide-rule m-0 list-none divide-y p-0">
					{@render rows()}
				</ul>{/snippet}
			{#snippet row(person)}
				{@const picked = selected.some(({ personId }) => personId === person.personId)}
				<li class="grid pb-2">
					<Checkbox
						label={person.fullName}
						class="min-h-12"
						checked={picked}
						disabled={atLimit && !picked}
						onchange={(event) => toggle(person, event.currentTarget.checked)}
					/>
					<small class="text-muted">{person.homeBranchName}</small>
				</li>
			{/snippet}
			{#snippet empty()}<EmptyState text={m.no_people_match()} />{/snippet}
		</InfiniteList>
	{:else}<p class="text-muted">{m.door_search_minimum()}</p>{/if}
{:else}<p class="text-muted">{m.counter_choose_session()}</p>{/if}

{#if selected.length}
	<ul class="m-0 grid list-none gap-2 p-0">
		{#each selected as person (person.key)}
			{@const index = draft.people.findIndex(({ key }) => key === person.key)}
			{@const path = 'people.' + index + '.personId'}
			<li class="flex flex-wrap items-center justify-between gap-2">
				<span>{person.displayName}</span>
				<Button
					variant="tertiary"
					aria-label={m.booking_remove_person({ name: person.displayName })}
					onclick={() => remove(person.key)}>{m.remove()}</Button
				>
				{#if errors[path]}<div class="w-full" {@attach track(path)}>
						<BlockError text={fieldError(errors[path])} />
					</div>{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if guests}
	<fieldset class="grid gap-2">
		<legend class="font-semibold">{m.counter_contact()}</legend>
		<div class="contents" {@attach track('guest.email')}>
			<TextField
				type="email"
				label={m.email()}
				bind:value={() => draft.guest.email ?? '', (value) => (draft.guest.email = value)}
				error={errors['guest.email']}
			/>
		</div>
		<div class="contents" {@attach track('guest.phone')}>
			<TextField
				type="tel"
				label={m.phone()}
				bind:value={draft.guest.phone}
				error={errors['guest.phone']}
			/>
		</div>
		{#if event.askAddress}
			<div class="contents" {@attach track('guest.address')}>
				<TextField
					label={m.address()}
					bind:value={() => draft.guest.address ?? '', (value) => (draft.guest.address = value)}
					error={errors['guest.address']}
				/>
			</div>
		{/if}
	</fieldset>
{/if}
