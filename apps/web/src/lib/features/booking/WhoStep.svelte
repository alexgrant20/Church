<script lang="ts">
	import type { EventDetail } from '@grii/shared';
	import BlockError from '$lib/components/BlockError.svelte';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import DateField from '$lib/components/DateField.svelte';
	import InfiniteList from '$lib/components/InfiniteList.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { serviceDay, serviceHours } from '$lib/components/service-format';
	import { Button } from '$lib/components/ui/button';
	import { getMyHousehold, type HouseholdPerson } from '$lib/features/member/member';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import type { FieldErrors } from '$lib/utils/form';
	import type { Draft, DraftPerson, Mode } from './booking';
	import GuestDetails from './GuestDetails.svelte';
	import CounterWho from './CounterWho.svelte';
	import { trackBookingField } from './booking-fields';

	const track = trackBookingField();

	const id = $props.id();

	let {
		event,
		draft = $bindable(),
		mode,
		errors
	}: { event: EventDetail; draft: Draft; mode: Mode; errors: FieldErrors } = $props();
	const atLimit = $derived(draft.people.length >= event.maxPeoplePerBooking);
	const asksBirthDate = $derived(
		event.ticketTypes.some(({ minAge, maxAge }) => minAge !== null || maxAge !== null)
	);
	const hasOnlyAgeTickets = $derived(
		event.ticketTypes.every(({ minAge, maxAge }) => minAge !== null || maxAge !== null)
	);
	const sessions = $derived(
		event.sessions.map(({ id, name, startsAt, endsAt }) => ({
			value: id,
			label: m.booking_session_option({
				name,
				date: m.event_date_time({
					day: serviceDay(startsAt, event.timezone),
					time: serviceHours(startsAt, endsAt, event.timezone)
				})
			})
		}))
	);

	async function loadHousehold(cursor: string | null) {
		const page = await getMyHousehold(cursor ?? undefined);
		// A restored ticket uses the birth date from the member's current household.
		for (const person of page.people) {
			const selected = draft.people.find(({ personId }) => personId === person.id);
			if (selected) {
				selected.birthDate = person.birthDate;
				selected.displayName = person.fullName;
			}
		}
		return { items: page.people, nextCursor: page.nextCursor };
	}

	function add(person?: HouseholdPerson) {
		if (atLimit) return;
		const key = person?.id ?? crypto.randomUUID();
		draft.people.push({
			key,
			personId: person?.id,
			displayName: person?.fullName ?? '',
			birthDate: person?.birthDate,
			ticketTypeId: '',
			addOns: [],
			answers: []
		});
	}

	function remove(key: string) {
		draft.people = draft.people.filter((person) => person.key !== key);
	}

	function label(person: DraftPerson, index: number) {
		return person.name || m.booking_guest_person({ number: index + 1 });
	}
</script>

<div class="grid gap-4">
	{#if sessions.length > 1}
		<div class="contents" {@attach track('sessionId')}>
			<ChoiceField
				density="member"
				label={m.booking_session()}
				options={sessions}
				bind:value={
					() => draft.sessionId,
					(id) => {
						if (mode === 'counter' && id !== draft.sessionId)
							draft.people = draft.people.filter(({ personId }) => !personId);
						draft.sessionId = id;
					}
				}
				error={errors.sessionId}
			/>
		</div>
	{:else if sessions[0]}<p>{sessions[0].label}</p>{/if}

	{#if mode === 'guest'}
		<GuestDetails bind:guest={draft.guest} address={event.askAddress} {errors} />
	{:else if mode === 'counter'}
		<CounterWho {event} bind:draft {errors} />
	{:else}
		<InfiniteList
			load={loadHousehold}
			key={(person) => person.id}
			resetKey={event.id}
			errorText={m.error_connection()}
		>
			{#snippet row(person)}
				{@const index = draft.people.findIndex(({ personId }) => personId === person.id)}
				{@const paths = ['people.' + index + '.personId', 'people.' + index + '.birthDate']}
				{@const invalid = paths.filter((path) => errors[path])}
				<div class="grid">
					<Checkbox
						label={person.fullName}
						class="min-h-12"
						checked={index >= 0}
						aria-invalid={invalid.length > 0}
						aria-describedby={invalid.length
							? invalid.map((path) => id + '-' + path).join(' ')
							: undefined}
						disabled={index < 0 && atLimit}
						onchange={(event) => (event.currentTarget.checked ? add(person) : remove(person.id))}
					/>
					{#each invalid as path (path)}
						<p id={id + '-' + path} {@attach track(path)} role="alert" class="text-negative">
							{fieldError(errors[path])}
						</p>
					{/each}
				</div>
			{/snippet}
			{#snippet empty()}<EmptyState text={m.booking_no_household()} />{/snippet}
		</InfiniteList>
	{/if}
	{#each draft.people as person, index (person.key)}
		{#if !person.personId}
			<div class="border-rule grid gap-2 border-t pt-3">
				{#if event.namesRequired || mode === 'counter'}
					<div class="contents" {@attach track('people.' + index + '.name')}>
						<TextField
							label={m.booking_person_name({ number: index + 1 })}
							bind:value={() => person.name ?? '', (value) => (person.name = value)}
							error={errors['people.' + index + '.name']}
						/>
					</div>
				{:else}
					<p>{label(person, index)}</p>
				{/if}
				{#if asksBirthDate}
					<div class="contents" {@attach track('people.' + index + '.birthDate')}>
						<DateField
							label={m.birth_date()}
							bind:value={() => person.birthDate ?? '', (value) => (person.birthDate = value)}
							error={errors['people.' + index + '.birthDate']}
						/>
					</div>
					{#if !hasOnlyAgeTickets}<p class="text-muted">{m.booking_age_optional()}</p>{/if}
				{/if}
				<Button variant="tertiary" class="justify-self-start" onclick={() => remove(person.key)}
					>{m.booking_remove_person({ name: label(person, index) })}</Button
				>
			</div>
		{/if}
	{/each}
	{#if (event.audience === 'public' || mode !== 'member') && !atLimit}
		<Button variant="secondary" onclick={() => add()}>{m.booking_add_someone()}</Button>
	{/if}
	{#if atLimit}<p class="text-muted">
			{m.booking_people_limit({ count: event.maxPeoplePerBooking })}
		</p>{/if}
	{#if errors.people}
		<div class="contents" {@attach track('people')}>
			<BlockError text={fieldError(errors.people)} />
		</div>
	{/if}
</div>
