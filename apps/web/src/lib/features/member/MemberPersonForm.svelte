<script lang="ts">
	import { memberUpdateInput } from '@grii/shared';
	import { ZodError } from 'zod';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api, ApiError, call } from '$lib/api/api';
	import { m } from '$lib/paraglide/messages.js';
	import { fieldError } from '$lib/utils/field-error';
	import { focusFirstInvalid, issueFields, type FieldErrors } from '$lib/utils/form';
	import { personValue } from '$lib/utils/format';
	import TextLink from '../../components/TextLink.svelte';
	import { Button } from '../../components/ui/button';
	import { toast } from '../../components/ui/sonner';
	import PersonFields from '../people/PersonFields.svelte';
	import type { PersonDraft } from '../people/person-form';
	import type { MyPerson } from './member';

	let { person, onreload }: { person: MyPerson; onreload: () => void } = $props();
	// svelte-ignore state_referenced_locally
	let value = $state<PersonDraft>({ ...person, identityNumber: '' });
	let errors = $state<FieldErrors>({});
	let busy = $state(false);
	let form: HTMLFormElement;
	const identityOpen = $derived(!person.identityMasked);
	const locked = $derived([
		{ label: m.member_id(), value: person.memberId, mono: true },
		{
			label: m.household_relation(),
			value: personValue('householdRelation', person.householdRelation)
		},
		{ label: m.birth_date(), value: personValue('birthDate', person.birthDate) },
		...(identityOpen
			? []
			: [{ label: m.identity_number(), value: person.identityMasked, mono: true }])
	]);

	function payload() {
		const { fullName, nickname, sex, phone, addressLine, countryCode } = value;
		const { provinceCode, cityCode, provinceName, cityName } = value;
		const identity = value.identityNumber
			? { identityType: value.identityType, identityNumber: value.identityNumber }
			: {};
		return memberUpdateInput.parse({
			...{ fullName, nickname, sex, phone, addressLine, countryCode },
			...{ provinceCode, cityCode, provinceName, cityName },
			...(identityOpen ? identity : {}),
			updatedAt: person.updatedAt
		});
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		try {
			await call(api.me.people({ id: person.id }).patch(payload()));
			toast.success(m.saved());
			await goto(resolve('/(member)/me/people/[id]', { id: person.id }));
		} catch (cause) {
			if (cause instanceof ZodError) errors = issueFields(cause);
			else if (cause instanceof ApiError && cause.fields) errors = cause.fields;
			else {
				toast.error(fieldError(cause instanceof ApiError ? cause.code : 'error_unexpected'));
				if (cause instanceof ApiError && cause.status === 409) onreload();
			}
			await focusFirstInvalid(form);
		} finally {
			busy = false;
		}
	}
</script>

<form bind:this={form} method="post" novalidate onsubmit={submit} class="mt-6 grid gap-6">
	<fieldset disabled={busy} class="min-w-0">
		<PersonFields
			{value}
			{errors}
			hidden={[
				'birthDate',
				'householdRelation',
				'email',
				...(identityOpen ? [] : ['identityNumber' as const])
			]}
			onchange={(next, nextErrors) => {
				value = next;
				errors = nextErrors;
			}}
		/>
	</fieldset>
	<section class="grid gap-3">
		<dl class="grid gap-3">
			{#each locked as row (row.label)}
				<div class="wrap-anywhere">
					<dt class="text-muted">{row.label}</dt>
					<dd class={row.mono ? 'font-mono tabular-nums' : undefined}>{row.value}</dd>
				</div>
			{/each}
		</dl>
		<p class="text-muted">{m.error_locked()}</p>
		<div class="wrap-anywhere">
			<dt class="text-muted">{m.email()}</dt>
			<dd>{person.email || m.missing_value()}</dd>
		</div>
		<TextLink href={'/me/people/' + person.id + '/email'}>{m.change_email()}</TextLink>
	</section>
	<Button type="submit" class="min-h-14 w-full" loading={busy} disabled={busy}>{m.save()}</Button>
</form>
