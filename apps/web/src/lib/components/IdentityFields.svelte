<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import ConfirmAction from './ConfirmAction.svelte';
	import Field from './Field.svelte';
	import { Button } from './ui/button';
	import { Input } from './ui/input';
	import { Label } from './ui/label';
	import * as Radio from './ui/radio-group';

	type IdentityType = 'nik' | 'passport';
	const id = $props.id();
	let {
		type = $bindable(null),
		number = $bindable(''),
		saved,
		onremove,
		errors = {},
		onblur
	}: {
		type: IdentityType | null;
		number: string;
		saved?: { type: IdentityType; masked: string };
		onremove?: () => void;
		errors?: { identityType?: string; identityNumber?: string };
		onblur?: () => void;
	} = $props();
	const types = ['nik', 'passport'] as const;
	let editing = $state(false);
	let confirmRemove = $state(false);
</script>

{#if saved && !editing}
	<div class="grid gap-1.5">
		<span class="font-medium">{m.identity_number()}</span>
		<div class="flex flex-wrap items-center gap-x-2">
			<span class="font-mono tabular-nums"
				>{m.masked_identity({ type: m[saved.type](), number: saved.masked })}</span
			>
			<Button variant="tertiary" onclick={() => (editing = true)}>{m.change()}</Button>
			<Button variant="tertiary" onclick={() => (confirmRemove = true)}
				>{m.remove_identity_number()}</Button
			>
		</div>
	</div>
	<ConfirmAction
		bind:open={confirmRemove}
		title={m.remove_identity_title()}
		label={m.remove_identity_number()}
		run={() => {
			onremove?.();
			editing = true;
		}}
	/>
{:else}
	<fieldset class="grid min-w-0 gap-3">
		<legend id={id + '-type'} class="font-medium">{m.identity_type()}</legend>
		<Radio.Root
			aria-labelledby={id + '-type'}
			value={type ?? ''}
			onValueChange={(next) => (type = types.find((item) => item === next) ?? null)}
			class="flex min-h-10 flex-wrap gap-x-6"
		>
			{#each types as item (item)}
				<div class="flex min-h-8 items-center gap-2">
					<Radio.Item id={id + '-' + item} value={item} />
					<Label for={id + '-' + item}>{m[item]()}</Label>
				</div>
			{/each}
		</Radio.Root>
		{#if errors.identityType}<small class="text-negative">{fieldError(errors.identityType)}</small
			>{/if}
		<Field id={id + '-number'} label={m.identity_number()} error={errors.identityNumber}>
			{#snippet children(props)}
				<Input
					{...props}
					class="font-mono tabular-nums"
					inputmode={type === 'nik' ? 'numeric' : 'text'}
					autocapitalize="characters"
					autocomplete="off"
					disabled={!type}
					value={number}
					oninput={(event) => (number = event.currentTarget.value)}
					{onblur}
				/>
			{/snippet}
		</Field>
	</fieldset>
{/if}
