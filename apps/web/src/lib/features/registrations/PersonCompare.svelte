<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import TextLink from '../../components/TextLink.svelte';
	import * as Table from '../../components/ui/table';
	import type { PersonRow } from './person-rows';

	let {
		name,
		href,
		submitted,
		stored
	}: { name: string; href: string; submitted: PersonRow[]; stored: PersonRow[] } = $props();
</script>

<Table.Root aria-label={m.compare_with({ name })}>
	<Table.Header>
		<Table.Row>
			<Table.Head><span class="sr-only">{m.field()}</span></Table.Head>
			<Table.Head>{m.submitted_value()}</Table.Head>
			<Table.Head>{m.stored_value()}</Table.Head>
		</Table.Row>
	</Table.Header>
	<Table.Body>
		{#each submitted as row, i (row.label)}
			{@const differs = row.value !== stored[i].value}
			<Table.Row style={differs ? 'background-color: var(--pill-warning-bg)' : undefined}>
				<Table.Head scope="row" class="text-muted text-xs font-normal">{row.label}</Table.Head>
				<Table.Cell class={['wrap-anywhere', row.mono && 'font-mono tabular-nums']}
					>{row.value}</Table.Cell
				>
				<Table.Cell class={['wrap-anywhere', row.mono && 'font-mono tabular-nums']}
					>{stored[i].value}</Table.Cell
				>
			</Table.Row>
		{/each}
	</Table.Body>
</Table.Root>
<TextLink {href} class="mt-2 inline-block">{m.open_record()}</TextLink>
