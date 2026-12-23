<script lang="ts">
	import { untrack } from 'svelte';
	import type { Currency } from '@grii/shared';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import BlockError from '$lib/components/BlockError.svelte';
	import DateField from '$lib/components/DateField.svelte';
	import TextField from '$lib/components/TextField.svelte';
	import Checkbox from '$lib/components/Checkbox.svelte';
	import Field from '$lib/components/Field.svelte';
	import ChoiceField from '$lib/components/ChoiceField.svelte';
	import { Button } from '$lib/components/ui/button';
	import { eventApi } from './setup-api';
	import { initialFields, parsePart, partFields, type Part, type PartKind } from './part-fields';

	let {
		eventId,
		kind,
		item,
		currency,
		timezone,
		warn,
		saved,
		sort
	}: {
		eventId: string;
		kind: PartKind;
		item?: Part;
		currency: Currency;
		timezone: string;
		warn?: boolean;
		saved: () => void;
		sort: number;
	} = $props();
	const id = $props.id();
	const fields = $derived(partFields(kind));
	let values = $state(untrack(() => initialFields(kind, item, currency, timezone)));
	let errors = $state<FieldErrors>({});
	let failure = $state('');
	let busy = $state(false);
	let form: HTMLFormElement;

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		errors = {};
		failure = '';
		const parsed = parsePart(kind, values, currency, timezone);
		if (!parsed.success) {
			errors = issueFields(parsed.error);
			return focusFirstInvalid(form);
		}
		busy = true;
		try {
			const body = kind === 'sessions' ? parsed.data : { ...parsed.data, sort };
			if (item) await call(api['event-parts']({ kind })({ id: item.id }).patch(body));
			else await call(eventApi(eventId)({ kind }).post(body));
			saved();
		} catch (error) {
			if (error instanceof ApiError && error.fields) errors = error.fields;
			else failure = fieldError(error instanceof ApiError ? error.code : 'error_unexpected');
		} finally {
			busy = false;
			if (Object.keys(errors).length) await focusFirstInvalid(form);
		}
	}
</script>

<form bind:this={form} onsubmit={save} novalidate class="grid gap-3">
	{#if warn}<p class="text-muted">{m.setup_price_warning()}</p>{/if}
	<fieldset disabled={busy} class="grid min-w-0 gap-3">
		{#each fields as field (field.key)}
			{#if field.type === 'check'}
				<Checkbox
					label={field.label}
					checked={values[field.key] === 'true'}
					onchange={(event) => (values[field.key] = String(event.currentTarget.checked))}
				/>
			{:else if field.type === 'choice'}
				<ChoiceField
					label={field.label}
					error={errors[field.key]}
					bind:value={values[field.key]}
					options={[
						{ value: 'text', label: m.setup_text() },
						{ value: 'choice', label: m.setup_choice() },
						{ value: 'yes_no', label: m.setup_yes_no() }
					]}
				/>
			{:else if field.type === 'lines'}
				{#if kind !== 'questions' || values.kind === 'choice'}
					<Field id={id + field.key} label={field.label} error={errors[field.key]}>
						{#snippet children(props)}
							<textarea
								{...props}
								bind:value={values[field.key]}
								class="ui-control w-full resize-y"
								rows="3"></textarea>
						{/snippet}
					</Field>
				{/if}
			{:else if field.type === 'date'}
				<DateField
					time
					label={field.label}
					bind:value={values[field.key]}
					error={errors[field.key]}
				/>
			{:else}
				<TextField label={field.label} bind:value={values[field.key]} error={errors[field.key]} />
			{/if}
		{/each}
	</fieldset>
	{#each Object.entries(errors).filter(([key]) => !fields.some((field) => field.key === key)) as [key, message] (key)}
		<p role="alert" class="text-negative">{fieldError(message)}</p>
	{/each}
	{#if failure}<BlockError text={failure} onretry={() => form.requestSubmit()} />{/if}
	<div><Button type="submit" loading={busy}>{m.save()}</Button></div>
</form>
