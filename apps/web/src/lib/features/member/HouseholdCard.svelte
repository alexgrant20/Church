<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { personValue } from '$lib/utils/format';
	import StatusPill from '../../components/StatusPill.svelte';
	import TextLink from '../../components/TextLink.svelte';
	import { buttonVariants } from '../../components/ui/button';
	import { ageOn } from '@grii/shared';
	import type { HouseholdPerson } from './member';

	let { person }: { person: HouseholdPerson } = $props();
	const number = new Intl.NumberFormat(getLocale());
	const age = $derived(
		m.age_years({
			age: number.format(ageOn(person.birthDate, new Date().toLocaleDateString('en-CA')))
		})
	);
</script>

<li class="border-border grid gap-2 rounded-xl border p-4">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<TextLink href={'/me/people/' + person.id} class="min-w-0 font-semibold wrap-anywhere"
			>{person.fullName}</TextLink
		>
		{#if person.canEdit}
			<TextLink
				href={'/me/people/' + person.id + '/edit'}
				class={buttonVariants({ variant: 'secondary' })}>{m.edit()}</TextLink
			>
		{/if}
	</div>
	<small class="font-mono tabular-nums">{person.memberId}</small>
	<small>{personValue('householdRelation', person.householdRelation)} · {age}</small>
	{#if person.missingIdentity}
		<div><StatusPill tone="warning" label={m.no_identity_number()} /></div>
	{/if}
</li>
