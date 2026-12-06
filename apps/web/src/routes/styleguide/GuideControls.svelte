<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { today } from '@internationalized/date';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import * as Select from '$lib/components/ui/select';
	import * as Radio from '$lib/components/ui/radio-group';
	import Field from '$lib/components/Field.svelte';
	import DateField from '$lib/components/DateField.svelte';
	import Specimen from './Specimen.svelte';
	import { previewClass, type Preview } from './preview';
	import { toast } from '$lib/components/ui/sonner';

	let { preview, reset }: { preview: Preview; reset: () => void } = $props();
	let name = $state(''),
		date = $state(''),
		relation = $state(''),
		sex = $state('');
	const disabled = $derived(preview === 'disabled');
	const sampleClass = $derived(previewClass(preview));
	const items = [
		{ value: 'head', label: m.head() },
		{ value: 'spouse', label: m.spouse() },
		{ value: 'child', label: m.child() }
	];
	const variants = ['primary', 'secondary', 'tertiary', 'danger-outline'] as const;
	const labels = {
		primary: m.primary,
		secondary: m.secondary,
		tertiary: m.tertiary,
		'danger-outline': m.danger_outline
	};
</script>

<Specimen id="buttons" title={m.buttons()} {preview} {reset} handles={['loading']}>
	<div class="flex flex-wrap gap-2">
		{#each variants as variant (variant)}
			<Button
				{variant}
				{disabled}
				loading={preview === 'loading'}
				class={sampleClass}
				aria-describedby={disabled ? 'buttons-reason' : undefined}
				onclick={() => toast.success(m.button_pressed({ label: labels[variant]() }))}
				>{labels[variant]()}</Button
			>
		{/each}
	</div>
	<Button
		variant="secondary"
		{disabled}
		loading={preview === 'loading'}
		class={sampleClass}
		aria-describedby={disabled ? 'buttons-reason' : undefined}
		onclick={() => toast.success(m.button_pressed({ label: m.sample_long_label() }))}
		>{m.sample_long_label()}</Button
	>
</Specimen>

<Specimen id="fields" title={m.fields()} {preview} {reset} handles={['error', 'empty']}>
	<div class="grid w-full max-w-sm gap-4">
		<Field
			label={m.full_name()}
			id="full-name"
			description={disabled ? m.readonly_reason() : m.guide_name_hint()}
			error={preview === 'error' ? 'error_name_required' : undefined}
		>
			{#snippet children(props)}<Input
					{...props}
					{disabled}
					class={sampleClass}
					bind:value={name}
				/>{/snippet}
		</Field>
		<Field label={m.sample_long_label()} id="long-label">
			{#snippet children(props)}<Input
					{...props}
					{disabled}
					class={sampleClass}
					aria-describedby={disabled ? 'fields-reason' : undefined}
				/>{/snippet}
		</Field>
	</div>
</Specimen>

<Specimen id="date-field" title={m.date_field()} {preview} {reset} handles={['error', 'empty']}>
	<DateField
		label={m.birth_date()}
		bind:value={date}
		max={today('Asia/Jakarta').toString()}
		{disabled}
		class={sampleClass}
		error={preview === 'error' ? 'error_birth_date' : undefined}
	/>
</Specimen>

<Specimen id="select" title={m.select()} {preview} {reset} handles={['error', 'empty']}>
	<div class="w-full max-w-sm">
		<Field
			id="relation"
			label={m.household_relation()}
			description={disabled ? m.readonly_reason() : undefined}
			error={preview === 'error' ? 'error_relation_required' : undefined}
		>
			{#snippet children(props)}
				<Select.Root type="single" {items} {disabled} bind:value={relation}>
					<Select.Trigger {...props} class={sampleClass}
						><Select.Value placeholder={m.choose_relation()} /></Select.Trigger
					>
					<Select.Content
						>{#each items as item (item.value)}<Select.Item {...item} />{/each}</Select.Content
					>
				</Select.Root>
			{/snippet}
		</Field>
	</div>
</Specimen>

<Specimen id="radio-group" title={m.radio_group()} {preview} {reset} handles={['error', 'empty']}>
	<fieldset class="grid gap-2">
		<legend id="sex-label">{m.sex()}</legend>
		<Radio.Root
			bind:value={sex}
			{disabled}
			aria-labelledby="sex-label"
			aria-invalid={preview === 'error' || undefined}
			aria-describedby={preview === 'error'
				? 'sex-error'
				: disabled
					? 'radio-group-reason'
					: undefined}
		>
			{#each ['male', 'female'] as value (value)}
				<div class="flex min-h-8 items-center gap-2">
					<Radio.Item {value} id={'sex-' + value} class={sampleClass} />
					<Label for={'sex-' + value}>{value === 'male' ? m.male() : m.female()}</Label>
				</div>
			{/each}
		</Radio.Root>
		{#if preview === 'error'}<small id="sex-error" class="text-negative"
				>{m.error_sex_required()}</small
			>{/if}
	</fieldset>
</Specimen>
