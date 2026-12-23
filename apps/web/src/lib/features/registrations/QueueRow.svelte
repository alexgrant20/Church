<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime.js';
	import { formatHistoryDate } from '$lib/utils/format';
	import StatusPill from '../../components/StatusPill.svelte';
	import TextLink from '../../components/TextLink.svelte';
	import * as Table from '../../components/ui/table';
	import type { QueueItem } from './registrations';

	let { item, phone }: { item: QueueItem; phone: boolean } = $props();
	const number = $derived(new Intl.NumberFormat(getLocale()));
	const name = $derived(item.registrantName ?? m.new_person());
	const kind = $derived(item.kind === 'household' ? m.kind_household() : m.kind_addition());
	const count = $derived(m.people_count({ count: number.format(item.peopleCount) }));
	const date = $derived(formatHistoryDate(new Date(item.createdAt)));
</script>

<Table.Row>
	<Table.Cell class="py-1">
		<div class="flex min-w-0 items-center gap-2">
			<TextLink href={'/registrations/' + item.id} class="truncate font-medium">{name}</TextLink>
			{#if phone}<StatusPill tone="neutral" label={kind} />{/if}
		</div>
		{#if phone}<small class="tabular-nums">{count} · {date}</small>{/if}
	</Table.Cell>
	{#if !phone}
		<Table.Cell><StatusPill tone="neutral" label={kind} /></Table.Cell>
		<Table.Cell class="text-right tabular-nums">{count}</Table.Cell>
		<Table.Cell class="tabular-nums">{date}</Table.Cell>
	{/if}
</Table.Row>
