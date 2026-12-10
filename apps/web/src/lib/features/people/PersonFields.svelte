<script lang="ts">
	import { personInput } from '@grii/shared';
	import { today } from '@internationalized/date';
	import { fieldError } from '$lib/utils/field-error';
	import { m } from '$lib/paraglide/messages.js';
	import type { FieldErrors } from '$lib/utils/form';
	import { personError, type PersonDraft } from '$lib/features/people/person-form';
	import AddressFields from '../../components/AddressFields.svelte';
	import type { Address } from '../../components/locations';
	import DateField from '../../components/DateField.svelte';
	import IdentityFields from '../../components/IdentityFields.svelte';
	import Field from '../../components/Field.svelte';
	import { Input } from '../../components/ui/input';
	import { Label } from '../../components/ui/label';
	import * as Radio from '../../components/ui/radio-group';
	import * as Select from '../../components/ui/select';

	const id = $props.id();
	let {
		value,
		errors,
		emailReadonly = false,
		savedIdentity,
		hidden = [],
		onchange
	}: {
		value: PersonDraft;
		errors: FieldErrors;
		emailReadonly?: boolean;
		savedIdentity?: { type: 'nik' | 'passport'; masked: string };
		hidden?: ('birthDate' | 'householdRelation' | 'email' | 'identityNumber')[];
		onchange: (person: PersonDraft, errors: FieldErrors) => void;
	} = $props();
	const textFields = {
		fullName: { label: m.full_name, type: 'text', optional: false },
		nickname: { label: m.nickname_optional, type: 'text', optional: true },
		phone: { label: m.phone_optional, type: 'tel', optional: true },
		email: { label: m.email_optional, type: 'email', optional: true }
	} as const;
	const sexes = personInput.shape.sex.options;
	const relations = personInput.shape.householdRelation.options.map((relation) => ({
		value: relation,
		label: m[relation]()
	}));

	function change<K extends keyof PersonDraft>(field: K, next: PersonDraft[K]) {
		if (next === value[field]) return;
		const remaining = { ...errors };
		delete remaining[field];
		onchange({ ...value, [field]: next }, remaining);
	}

	function changeAddress(next: Address, cleared: (keyof Address)[]) {
		const remaining = { ...errors };
		for (const key of cleared) delete remaining[key];
		onchange({ ...value, ...next }, remaining);
	}

	function validate(field: keyof PersonDraft) {
		if (errors[field]) return;
		const parsed = personInput.shape[field].safeParse(value[field]);
		if (!parsed.success)
			onchange(value, {
				...errors,
				[field]: personError(field, parsed.error.issues[0].message, value)
			});
	}

	function leaveGroup(
		event: FocusEvent & { currentTarget: HTMLElement },
		field: keyof PersonDraft
	) {
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) validate(field);
	}
</script>

{#snippet textField(key: keyof typeof textFields)}
	{@const field = textFields[key]}
	<Field id={id + '-' + key} label={field.label()} error={errors[key]}>
		{#snippet children(props)}
			<Input
				{...props}
				type={field.type}
				value={value[key] ?? ''}
				required={!field.optional}
				readonly={key === 'email' && emailReadonly}
				oninput={(event) => change(key, event.currentTarget.value || (field.optional ? null : ''))}
				onblur={() => validate(key)}
			/>
		{/snippet}
	</Field>
{/snippet}

<div class="grid items-start gap-x-6 gap-y-4 sm:grid-cols-2">
	{@render textField('fullName')}
	{@render textField('nickname')}
	<fieldset onfocusout={(event) => leaveGroup(event, 'sex')}>
		<legend id={id + '-sex'} class="font-medium">{m.sex()}</legend>
		<Radio.Root
			aria-labelledby={id + '-sex'}
			aria-required="true"
			aria-invalid={errors.sex ? true : undefined}
			aria-describedby={errors.sex ? id + '-sex-error' : undefined}
			value={value.sex}
			onValueChange={(next) => change('sex', sexes.find((sex) => sex === next) ?? '')}
			class="min-h-10"
		>
			{#each sexes as sex (sex)}
				<div class="flex min-h-8 items-center gap-2">
					<Radio.Item id={id + '-' + sex} value={sex} />
					<Label for={id + '-' + sex}>{m[sex]()}</Label>
				</div>
			{/each}
		</Radio.Root>
		{#if errors.sex}<small id={id + '-sex-error'} class="text-negative"
				>{fieldError(errors.sex)}</small
			>{/if}
	</fieldset>
	{#if !hidden.includes('birthDate')}
		<div onfocusout={(event) => leaveGroup(event, 'birthDate')}>
			<DateField
				label={m.birth_date()}
				max={today('Asia/Jakarta').toString()}
				error={errors.birthDate}
				bind:value={() => value.birthDate, (next) => change('birthDate', next)}
			/>
		</div>
	{/if}
	{@render textField('phone')}
	{#if !hidden.includes('email')}{@render textField('email')}{/if}
	{#if !hidden.includes('identityNumber')}
		<IdentityFields
			saved={savedIdentity}
			onremove={() => onchange({ ...value, identityType: null, identityNumber: null }, {})}
			bind:type={() => value.identityType ?? null, (next) => change('identityType', next)}
			bind:number={() => value.identityNumber ?? '', (next) => change('identityNumber', next)}
			{errors}
		/>
	{/if}
	<AddressFields
		value={{ ...value, countryCode: value.countryCode ?? 'ID' }}
		{errors}
		onchange={changeAddress}
	/>
	{#if !hidden.includes('householdRelation')}
		<Field label={m.household_relation()} id={id + '-relation'} error={errors.householdRelation}>
			{#snippet children(props)}
				<Select.Root
					type="single"
					items={relations}
					value={value.householdRelation}
					onValueChange={(next) =>
						change('householdRelation', relations.find((item) => item.value === next)?.value ?? '')}
				>
					<Select.Trigger
						{...props}
						aria-required="true"
						onblur={() => validate('householdRelation')}
					>
						<Select.Value placeholder={m.choose_relation()} />
					</Select.Trigger>
					<Select.Content
						>{#each relations as item (item.value)}<Select.Item {...item} />{/each}</Select.Content
					>
				</Select.Root>
			{/snippet}
		</Field>
	{/if}
</div>
