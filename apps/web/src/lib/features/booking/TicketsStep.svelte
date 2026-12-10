<script lang="ts">
	import { formatMoney, type EventDetail } from '@grii/shared';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import type { FieldErrors } from '$lib/utils/form';
	import { fittingTickets, type Draft, type DraftPerson } from './booking';
	import { personLabel } from './person-label';
	import { trackBookingField } from './booking-fields';

	const track = trackBookingField();

	let {
		event,
		draft = $bindable(),
		errors
	}: { event: EventDetail; draft: Draft; errors: FieldErrors } = $props();
	const money = (price: number) =>
		price === 0 ? m.event_free() : formatMoney(price, event.currency);

	function options(person: DraftPerson) {
		return fittingTickets(event, draft, person)
			.filter(({ price }) => event.onlinePayment || price === 0)
			.map(({ id, name, price }) => ({
				value: id,
				label: m.booking_review_line({ ticket: name, price: money(price) })
			}));
	}
</script>

<div class="grid gap-5">
	{#each draft.people as person, index (person.key)}
		{@const name = personLabel(person, index)}
		{@const tickets = options(person)}
		{@const path = 'people.' + index}
		<fieldset class="grid min-w-0 gap-2">
			<legend class="mb-2 font-semibold">{name}</legend>
			{#if tickets.length}
				<div class="contents" {@attach track(path + '.ticketTypeId')}>
					<ChoiceField
						density="member"
						label={m.booking_choose_ticket({ name })}
						options={tickets}
						bind:value={person.ticketTypeId}
						error={errors[path + '.ticketTypeId']}
					/>
				</div>
			{:else}<p role="alert">{m.booking_no_ticket()}</p>{/if}

			{#each event.addOns as extra (extra.id)}
				{@const selected = person.addOns.findIndex(({ addOnId }) => addOnId === extra.id)}
				{#if event.onlinePayment || extra.price === 0}
					<Checkbox
						label={m.booking_add_on_label({ name: extra.name, price: money(extra.price) })}
						class="min-h-12"
						checked={selected >= 0}
						onchange={(event) => {
							if (event.currentTarget.checked) person.addOns.push({ addOnId: extra.id });
							else person.addOns = person.addOns.filter(({ addOnId }) => addOnId !== extra.id);
						}}
					/>
					{#if selected >= 0 && extra.choices}
						{@const choicePath = path + '.addOns.' + selected + '.choice'}
						<div class="contents" {@attach track(choicePath)}>
							<ChoiceField
								density="member"
								label={m.booking_option({ name: extra.name })}
								options={extra.choices.map((choice) => ({ label: choice, value: choice }))}
								bind:value={
									() => person.addOns[selected]?.choice ?? '',
									(value) => {
										if (person.addOns[selected]) person.addOns[selected].choice = value;
									}
								}
								error={errors[choicePath]}
							/>
						</div>
					{/if}
				{/if}
			{/each}
			{#each person.addOns as extra, extraIndex (extra)}
				{@const extraPath = path + '.addOns.' + extraIndex + '.addOnId'}
				{#if errors[extraPath]}
					<p {@attach track(extraPath)} role="alert" class="text-negative">
						{fieldError(errors[extraPath])}
					</p>
				{/if}
			{/each}
		</fieldset>
	{/each}
</div>
