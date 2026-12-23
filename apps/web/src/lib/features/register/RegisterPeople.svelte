<script lang="ts">
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { m } from '$lib/paraglide/messages.js';
	import { focusFirstInvalid } from '$lib/utils/form';
	import { fieldError } from '$lib/utils/field-error';
	import PersonFields from '../people/PersonFields.svelte';
	import { Button } from '../../components/ui/button';
	import { checkDraft, emptyPerson, type RegisterBlock } from './register-draft';

	let {
		blocks = $bindable(),
		formError = $bindable(''),
		oncontinue
	}: { blocks: RegisterBlock[]; formError?: string; oncontinue: () => void } = $props();
	const number = $derived(new Intl.NumberFormat(getLocale()));
	let form: HTMLFormElement;

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const errors = checkDraft(blocks);
		if (!errors) return oncontinue();
		blocks.forEach((block, i) => (block.errors = errors.people[i]));
		formError = errors.form ?? '';
		await focusFirstInvalid(form);
	}
</script>

<form bind:this={form} method="post" novalidate onsubmit={submit} class="mt-6 grid gap-6">
	{#each blocks as block, index (block.key)}
		<fieldset aria-labelledby={'person-' + block.key} class="border-rule min-w-0 border-t">
			<div class="mt-4 mb-4 flex min-h-12 items-center justify-between gap-3">
				<h2 id={'person-' + block.key}>
					{m.person_number({ number: number.format(index + 1) })}
				</h2>
				{#if index > 0}
					<Button variant="tertiary" onclick={() => blocks.splice(index, 1)}>{m.remove()}</Button>
				{/if}
			</div>
			<PersonFields
				value={block.value}
				errors={block.errors}
				emailReadonly={index === 0}
				onchange={(value, errors) => {
					block.value = value;
					block.errors = errors;
				}}
			/>
		</fieldset>
	{/each}
	{#if blocks.length < 20}
		<Button variant="secondary" onclick={() => blocks.push(emptyPerson(blocks[0].value))}>
			{m.add_another_person()}
		</Button>
	{:else}
		<p>{m.registration_limit()}</p>
	{/if}
	{#if formError}<p role="alert" class="text-negative">{fieldError(formError)}</p>{/if}
	<Button type="submit" class="min-h-14 w-full">{m.continue_action()}</Button>
</form>
