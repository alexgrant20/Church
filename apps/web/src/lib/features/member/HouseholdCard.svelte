<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { personValue } from '$lib/utils/format';
	import Avatar from '$lib/components/Avatar.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { ageOn } from '@grii/shared';
	import MePhoto from './MePhoto.svelte';
	import type { HouseholdPerson } from './member';

	let {
		person,
		self,
		src,
		onPhotoChange
	}: {
		person: HouseholdPerson;
		self: boolean;
		src: string | null;
		onPhotoChange: (id: string, photo: Blob | null) => void;
	} = $props();
	const number = $derived(new Intl.NumberFormat(getLocale()));
	const age = $derived(
		m.age_years({
			age: number.format(ageOn(person.birthDate, new Date().toLocaleDateString('en-CA')))
		})
	);
</script>

<li class="grid min-w-0 gap-2 py-2">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<div class="flex min-w-0 flex-wrap items-center gap-3">
			<Avatar name={person.fullName} {src} size={48} />
			<div class="min-w-0">
				<TextLink
					href={'/me/people/' + person.id}
					class="flex min-h-12 items-center font-medium wrap-anywhere no-underline hover:underline"
				>
					{person.fullName}
				</TextLink>
				<small class="text-muted block"
					>{m.household_person_meta({
						relation: self
							? m.household_you()
							: personValue('householdRelation', person.householdRelation),
						age
					})}</small
				>
				<small class="font-mono tabular-nums">{person.memberId}</small>
			</div>
		</div>
		{#if person.canEdit}
			<div class="flex flex-wrap gap-2">
				<TextLink
					href={'/me/people/' + person.id + '/edit'}
					class={[buttonVariants({ variant: 'secondary' }), 'no-underline']}
				>
					{m.edit()}
				</TextLink>
				{#if !self}<MePhoto {person} {src} onChange={onPhotoChange} />{/if}
			</div>
		{/if}
	</div>
	{#if person.missingIdentity}
		<div><StatusPill tone="warning" label={m.no_identity_number()} /></div>
	{/if}
</li>
