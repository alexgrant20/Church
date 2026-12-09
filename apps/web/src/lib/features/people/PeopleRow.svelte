<script lang="ts">
	import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical';
	import type { api } from '$lib/api/api';
	import { formatBirthDate } from '$lib/utils/format';
	import { m } from '$lib/paraglide/messages.js';
	import StatusPill from '../../components/StatusPill.svelte';
	import TextLink from '../../components/TextLink.svelte';
	import * as Menu from '../../components/ui/dropdown-menu';
	import * as Table from '../../components/ui/table';

	type Person = NonNullable<Awaited<ReturnType<typeof api.people.get>>['data']>['items'][number];
	let {
		person,
		phone,
		desktop,
		writable
	}: { person: Person; phone: boolean; desktop: boolean; writable: boolean } = $props();
	const href = $derived('/people/' + person.id);
	const date = $derived(formatBirthDate(person.birthDate));
	const sex = $derived(m[person.sex]());
	const relation = $derived(m[person.householdRelation]());
</script>

<Table.Row>
	<Table.Cell class="py-1">
		<div class="flex min-w-0 items-center gap-2">
			<TextLink {href} title={person.fullName} class="truncate font-medium"
				>{person.fullName}</TextLink
			>
			{#if phone}<StatusPill tone="neutral" label={relation} />{/if}
		</div>
		{#if phone}
			<small class="block font-mono tabular-nums">{person.memberId}</small>
			<small
				>{person.nickname
					? m.person_summary_nickname({ nickname: person.nickname, sex, date, city: person.city })
					: m.person_summary({ sex, date, city: person.city })}</small
			>
		{:else if !desktop}
			<small
				>{person.nickname
					? m.nickname_city({ nickname: person.nickname, city: person.city })
					: person.city}</small
			>
		{:else if person.nickname}
			<small>{person.nickname}</small>
		{/if}
	</Table.Cell>
	{#if !phone}
		<Table.Cell class="font-mono tabular-nums">{person.memberId}</Table.Cell>
		<Table.Cell>{sex}</Table.Cell>
		<Table.Cell><time datetime={person.birthDate}>{date}</time></Table.Cell>
		<Table.Cell>{relation}</Table.Cell>
		{#if desktop}<Table.Cell>{person.city}</Table.Cell>{/if}
	{/if}
	<Table.Cell class="text-right">
		<Menu.Root>
			<Menu.Trigger class="ui-icon-button" aria-label={m.person_actions({ name: person.fullName })}>
				<EllipsisVertical aria-hidden="true" />
			</Menu.Trigger>
			<Menu.Content align="end">
				<Menu.Item>
					{#snippet child({ props })}<TextLink {...props} {href}>{m.open()}</TextLink>{/snippet}
				</Menu.Item>
				{#if writable}
					<Menu.Item>
						{#snippet child({ props })}<TextLink {...props} href={href + '/edit'}
								>{m.edit()}</TextLink
							>{/snippet}
					</Menu.Item>
				{/if}
			</Menu.Content>
		</Menu.Root>
	</Table.Cell>
</Table.Row>
