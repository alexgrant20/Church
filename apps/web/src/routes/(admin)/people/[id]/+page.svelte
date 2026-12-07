<script lang="ts">
	import type { PersonInput } from '@grii/shared';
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
	import { personLabels } from '$lib/features/people/person-detail';
	import { personValue } from '$lib/utils/format';

	let { params }: PageProps = $props();
	const sections = [
		{
			label: m.personal_details,
			fields: ['fullName', 'nickname', 'sex', 'birthDate', 'householdRelation']
		},
		{ label: m.contact_details, fields: ['phone', 'email', 'addressLine', 'city'] }
	] satisfies { label: () => string; fields: (keyof PersonInput)[] }[];
</script>

<PersonRecord id={params.id}>
	{#snippet loading()}
		<div role="status" aria-label={m.loading()} class="grid gap-4">
			<div class="border-border grid gap-2 rounded-xl border p-4">
				<Skeleton class="h-6 w-2/5" /><Skeleton class="h-4 w-3/5" />
			</div>
			<Skeleton class="h-8 w-48 max-w-full" />
			<div class="grid items-start gap-4 sm:grid-cols-2">
				{#each sections as section (section.label)}
					<div class="border-border grid gap-3 rounded-xl border p-4">
						<Skeleton class="h-6 w-28" />
						{#each section.fields as field (field)}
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
					{#each sections as section (section.label)}
						<section class="border-border col-span-6 min-w-0 rounded-xl border p-4 sm:col-span-3">
							<h2 class="text-base">{section.label()}</h2>
							<dl class="mt-3 grid gap-3">
								{#each section.fields as field (field)}
									<div class="wrap-anywhere">
										<dt class="text-muted text-xs">{personLabels[field]()}</dt>
										<dd
											class:text-muted={!person[field]}
											class:tabular-nums={field === 'birthDate'}
										>
											{personValue(field, person[field])}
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
