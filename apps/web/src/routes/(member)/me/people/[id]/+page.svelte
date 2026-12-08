<script lang="ts">
	import type { PageProps } from './$types';
	import { ApiError } from '$lib/api/api';
	import BlockError from '$lib/components/BlockError.svelte';
	import PageTitle from '$lib/components/PageTitle.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { buttonVariants } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { getMyPerson, type MyPerson } from '$lib/features/member/member';
	import { m } from '$lib/paraglide/messages.js';
	import { formatAddress, personValue } from '$lib/utils/format';

	let { params }: PageProps = $props();
	let request = $derived(getMyPerson(params.id));

	function rows(person: MyPerson) {
		return [
			{ label: m.member_id(), value: person.memberId, mono: true },
			{ label: m.nickname(), value: person.nickname },
			{ label: m.sex(), value: personValue('sex', person.sex) },
			{ label: m.birth_date(), value: personValue('birthDate', person.birthDate) },
			{
				label: m.household_relation(),
				value: personValue('householdRelation', person.householdRelation)
			},
			{ label: m.identity_number(), value: person.identityMasked, mono: true },
			{ label: m.phone(), value: person.phone },
			{ label: m.email(), value: person.email },
			{ label: m.address(), value: formatAddress(person) }
		];
	}
</script>

<TextLink href="/me" class="mb-3 inline-block">{m.my_household()}</TextLink>
{#await request}
	<div role="status" aria-label={m.loading()}><Skeleton class="h-8 w-2/3" /></div>
{:then person}
	<PageTitle title={person.fullName} />
	<dl class="mt-6 grid gap-4">
		{#each rows(person) as row (row.label)}
			<div class="wrap-anywhere">
				<dt class="text-muted">{row.label}</dt>
				<dd class={row.mono && row.value ? 'font-mono tabular-nums' : undefined}>
					{row.value || m.missing_value()}
				</dd>
			</div>
		{/each}
	</dl>
	{#if person.canEdit}
		<TextLink
			href={'/me/people/' + person.id + '/edit'}
			class={[buttonVariants({}), 'mt-6 min-h-14 w-full']}>{m.edit()}</TextLink
		>
	{/if}
{:catch error}
	{#if error instanceof ApiError && error.status === 404}
		<BlockError text={m.person_not_found()} />
	{:else}
		<BlockError text={m.load_person_error()} onretry={() => (request = getMyPerson(params.id))} />
	{/if}
{/await}
