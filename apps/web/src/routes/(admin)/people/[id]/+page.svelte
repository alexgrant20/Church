<script lang="ts">
	import { maskIdentity } from '@grii/shared';
	import type { PageProps } from './$types';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import HistoryList from '$lib/components/HistoryList.svelte';
	import PersonHeader from '$lib/features/people/PersonHeader.svelte';
	import PersonRecord from '$lib/features/people/PersonRecord.svelte';
	import StatusPill from '$lib/components/StatusPill.svelte';
	import TextLink from '$lib/components/TextLink.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as Tabs from '$lib/components/ui/tabs';
	import { m } from '$lib/paraglide/messages.js';
	import type { PersonDetail } from '$lib/features/people/person-detail';
	import { formatAddress, personValue } from '$lib/utils/format';

	let { params }: PageProps = $props();
	type Row = { label: () => string; value: string | null; mono?: boolean; numeric?: boolean };
	function sections(person: PersonDetail): { label: () => string; rows: Row[] }[] {
		const { identityType, identityNumber } = person;
		return [
			{
				label: m.personal_details,
				rows: [
					{ label: m.full_name, value: person.fullName },
					{ label: m.nickname, value: person.nickname },
					{ label: m.sex, value: personValue('sex', person.sex) },
					{ label: m.birth_date, value: personValue('birthDate', person.birthDate), numeric: true },
					{
						label: m.household_relation,
						value: personValue('householdRelation', person.householdRelation)
					},
					{
						label: m.identity_number,
						value:
							identityType && identityNumber ? maskIdentity(identityType, identityNumber) : null,
						mono: true
					}
				]
			},
			{
				label: m.contact_details,
				rows: [
					{ label: m.phone, value: person.phone },
					{ label: m.email, value: person.email },
					{ label: m.address, value: formatAddress(person) }
				]
			}
		];
	}
	const skeleton = [6, 3];
</script>

<PersonRecord id={params.id}>
	{#snippet loading()}
		<div role="status" aria-label={m.loading()} class="grid gap-4">
			<div class="border-border grid gap-2 rounded-xl border p-4">
				<Skeleton class="h-6 w-2/5" /><Skeleton class="h-4 w-3/5" />
			</div>
			<Skeleton class="h-8 w-48 max-w-full" />
			<div class="grid items-start gap-4 sm:grid-cols-2">
				{#each skeleton as count, i (i)}
					<div class="border-border grid gap-3 rounded-xl border p-4">
						<Skeleton class="h-6 w-28" />
						{#each { length: count }, j (j)}
							<div class="grid gap-1">
								<Skeleton class="h-3.5 w-16" /><Skeleton class="h-5 w-1/2" />
							</div>
						{/each}
					</div>
				{/each}
			</div>
		</div>
	{/snippet}
	{#snippet children(person)}
		<PersonHeader {person} />
		<Tabs.Root value="profile" class="mt-4">
			<Tabs.List aria-label={person.fullName}>
				<Tabs.Trigger value="profile">{m.profile()}</Tabs.Trigger>
				<Tabs.Trigger value="household">{m.household()}</Tabs.Trigger>
				<Tabs.Trigger value="history">{m.history()}</Tabs.Trigger>
			</Tabs.List>
			<Tabs.Content value="profile">
				<div class="grid grid-cols-6 items-start gap-4">
					{#each sections(person) as section (section.label)}
						<section class="border-border col-span-6 min-w-0 rounded-xl border p-4 sm:col-span-3">
							<h2 class="text-base">{section.label()}</h2>
							<dl class="mt-3 grid gap-3">
								{#each section.rows as row (row.label)}
									<div class="wrap-anywhere">
										<dt class="text-muted text-xs">{row.label()}</dt>
										<dd
											class:text-muted={!row.value}
											class:tabular-nums={row.numeric || row.mono}
											class:font-mono={row.mono && row.value}
										>
											{row.value ?? m.missing_value()}
										</dd>
									</div>
								{/each}
							</dl>
						</section>
					{/each}
				</div>
			</Tabs.Content>
			<Tabs.Content value="household">
				{#if person.householdMembers.length}
					<ul class="m-0 list-none p-0">
						{#each person.householdMembers as member (member.id)}
							<li
								class="border-rule flex min-h-12 items-center justify-between gap-3 border-b py-2"
							>
								<TextLink
									href={'/people/' + member.id}
									class="min-w-0 wrap-anywhere"
									aria-current={person.id === member.id ? 'page' : undefined}
									>{member.fullName}</TextLink
								>
								<StatusPill label={m[member.householdRelation]()} tone="neutral" />
							</li>
						{/each}
					</ul>
				{:else}
					<EmptyState
						text={m.no_people()}
						action={{
							label: m.add_to_household(),
							href: '/households/' + person.householdId + '/add?from=' + person.id
						}}
					/>
				{/if}
			</Tabs.Content>
			<Tabs.Content value="history"><HistoryList id={person.id} /></Tabs.Content>
		</Tabs.Root>
	{/snippet}
</PersonRecord>
