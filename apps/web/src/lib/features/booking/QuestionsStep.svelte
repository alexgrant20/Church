<script lang="ts">
	import type { EventDetail } from '@grii/shared';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import type { FieldErrors } from '$lib/utils/form';
	import type { Draft } from './booking';
	import { personLabel } from './person-label';
	import { trackBookingField } from './booking-fields';

	const track = trackBookingField();

	type Question = EventDetail['questions'][number];
	let {
		event,
		draft = $bindable(),
		errors
	}: { event: EventDetail; draft: Draft; errors: FieldErrors } = $props();
	const common = $derived(event.questions.filter(({ perPerson }) => !perPerson));
	const perPerson = $derived(event.questions.filter(({ perPerson }) => perPerson));
	const yesNo = $derived([
		{ value: 'yes', label: m.booking_yes() },
		{ value: 'no', label: m.booking_no() }
	]);

	function write(answers: Draft['answers'], questionId: string, value: string) {
		const index = answers.findIndex((answer) => answer.questionId === questionId);
		if (index !== -1) answers[index].value = value;
		else answers.push({ questionId, value });
	}
</script>

{#snippet field(question: Question, answers: Draft['answers'], label: string, path: string)}
	{@const read = () => answers.find(({ questionId }) => questionId === question.id)?.value ?? ''}
	{@const update = (value: string) => write(answers, question.id, value)}
	<div class="contents" {@attach track(path)}>
		{#if question.kind === 'text'}
			<TextField {label} error={errors[path]} bind:value={read, update} />
		{:else}
			<ChoiceField
				density="member"
				{label}
				error={errors[path]}
				bind:value={read, update}
				options={question.kind === 'yes_no'
					? yesNo
					: (question.choices ?? []).map((value) => ({ value, label: value }))}
			/>
		{/if}
	</div>
{/snippet}

<div class="grid gap-4">
	{#each common as question (question.id)}
		{@render field(question, draft.answers, question.label, 'answers.' + question.id)}
	{/each}
	{#if perPerson.length}
		{#each draft.people as person, index (person.key)}
			{@const name = personLabel(person, index)}
			<fieldset class="grid gap-3">
				<legend class="mb-2 font-semibold">{name}</legend>
				{#each perPerson as question (question.id)}
					{@render field(
						question,
						person.answers,
						m.booking_question_for_person({ question: question.label, name }),
						'people.' + index + '.answers.' + question.id
					)}
				{/each}
			</fieldset>
		{/each}
	{/if}
</div>
